import * as vscode from "vscode";
import { message } from "../shared/messages.js";
import { parseWebviewMessage, type DiffMessage, type DiffTexts } from "../shared/protocol.js";
import { LARGE_FILE_BYTES } from "./editor-provider.js";
import { headOf, onRepositoryChange, workingFile } from "./git.js";
import { formatOf, interfaceLocale, nameOf, openLink, pageHtml, preparePage } from "./page.js";
import { loadSyntaxColors } from "./theme.js";
import { readDiffLayout, readView, saveView, VIEW_SETTINGS } from "./view-settings.js";

export const DIFF_TYPE = "raasta.diff";

const UPDATE_DELAY_MS = 50;

interface Pair {
  original: vscode.Uri;
  modified: vscode.Uri;
}

const isMarkdown = (uri: vscode.Uri) => /\.mdx?$/i.test(uri.path);
const keyOf = (pair: Pair) => `${pair.original.toString()}\n${pair.modified.toString()}`;
const warn = (key: Parameters<typeof message>[1], ...values: string[]) =>
  void vscode.window.showWarningMessage(message(interfaceLocale(), key, ...values));

/**
 * Tabs that show the changes in a document as Raasta renders it. They are plain webviews, because
 * VS Code lets only its own extensions replace the diff editor.
 */
export class RaastaDiffs implements vscode.WebviewPanelSerializer<unknown> {
  private readonly panels = new Map<vscode.WebviewPanel, Pair>();

  constructor(
    private readonly extensionUri: vscode.Uri,
    /** Bring what was just typed in Raasta into the document. */
    private readonly settle: (uri: vscode.Uri) => Promise<void>,
  ) {}

  /** Show the changes of an open text diff, or else those of a file since the last commit. */
  async show(input: unknown, uri?: vscode.Uri): Promise<void> {
    const pair = input instanceof vscode.TabInputTextDiff ? input : uri && isMarkdown(uri) ? await headOf(uri) : null;
    if (typeof pair === "string") return warn(pair, nameOf(uri!));
    if (!pair || !isMarkdown(pair.modified)) return warn("changesNone");
    for (const [panel, open] of this.panels) if (keyOf(open) === keyOf(pair)) return panel.reveal();
    await this.settle(pair.modified);
    let texts: DiffTexts;
    try {
      texts = await read(pair);
    } catch (error) {
      void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
      return;
    }
    if (Buffer.byteLength(texts.original) + Buffer.byteLength(texts.modified) > 2 * LARGE_FILE_BYTES)
      return warn("changesLarge", nameOf(pair.modified));
    const title = message(interfaceLocale(), "changesTitle", nameOf(pair.modified));
    const options = { retainContextWhenHidden: true, enableFindWidget: true };
    this.fill(vscode.window.createWebviewPanel(DIFF_TYPE, title, vscode.ViewColumn.Active, options), pair);
  }

  /** The changes in the active tab as text. */
  async showText(): Promise<void> {
    const pair = this.active();
    if (pair) await this.openText(pair);
  }

  /** The file behind the active tab, when that tab shows changes. */
  activeFile(): vscode.Uri | undefined {
    const pair = this.active();
    return pair && workingFile(pair.modified);
  }

  /** VS Code calls this for tabs that were open when it closed. */
  async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
    const { original, modified } = (state ?? {}) as Record<string, unknown>;
    if (typeof original !== "string" || typeof modified !== "string") return panel.dispose();
    const pair = { original: vscode.Uri.parse(original), modified: vscode.Uri.parse(modified) };
    if (!isMarkdown(pair.modified)) return panel.dispose();
    this.fill(panel, pair);
  }

  private active(): Pair | undefined {
    return [...this.panels].find(([panel]) => panel.active)?.[1];
  }

  private async openText({ original, modified }: Pair): Promise<void> {
    const title = message(interfaceLocale(), "changesTitle", nameOf(modified));
    await vscode.commands.executeCommand("vscode.diff", original, modified, title);
  }

  private fill(panel: vscode.WebviewPanel, pair: Pair): void {
    const { webview } = panel;
    const file = workingFile(pair.modified);
    const bases = preparePage(webview, this.extensionUri, file);
    const post = (m: DiffMessage) => void webview.postMessage(m);
    let update: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      update ??= setTimeout(async () => {
        update = undefined;
        try {
          post({ type: "texts", ...(await read(pair)) });
        } catch {
          // A deleted file keeps its last comparison on screen.
        }
      }, UPDATE_DELAY_MS);
    };
    const isOurs = (uri: vscode.Uri) =>
      uri.toString() === pair.modified.toString() || uri.toString() === pair.original.toString();

    this.panels.set(panel, pair);
    panel.iconPath = new vscode.ThemeIcon("diff-single");
    const subscriptions = [
      webview.onDidReceiveMessage(async (raw: unknown) => {
        const m = parseWebviewMessage(raw);
        switch (m?.type) {
          case "ready":
            return post({
              type: "init",
              // After a restart, the file or its repository may be gone.
              ...(await read(pair).catch(() => ({ original: "", modified: "" }))),
              source: { original: pair.original.toString(), modified: pair.modified.toString() },
              format: formatOf(pair.modified),
              locale: interfaceLocale(),
              view: readView(),
              layout: readDiffLayout(),
              ...bases,
            });
          case "theme":
            return post({ type: "syntax", themeId: m.id, colors: await loadSyntaxColors(m.id) });
          case "openLink":
            return openLink(m.href, file);
          case "showSource":
            return this.openText(pair);
          case "layout":
            return saveView({ diffLayout: m.layout }).catch((error: unknown) => {
              void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
            });
        }
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.contentChanges.length && isOurs(e.document.uri)) refresh();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("raasta.interfaceLanguage")) post({ type: "locale", locale: interfaceLocale() });
        if (e.affectsConfiguration("raasta.diffLayout")) post({ type: "layout", layout: readDiffLayout() });
        if (VIEW_SETTINGS.some((name) => e.affectsConfiguration(`raasta.${name}`)))
          post({ type: "view", view: readView() });
      }),
      // VS Code reports no changes for a file that no editor has open.
      ...[pair.original, pair.modified]
        .filter((uri) => uri.scheme === "file")
        .map((uri) => {
          const folder = vscode.Uri.joinPath(uri, "..");
          const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, "*"));
          const changed = (other: vscode.Uri) => other.toString() === uri.toString() && refresh();
          return vscode.Disposable.from(watcher, watcher.onDidChange(changed), watcher.onDidCreate(changed));
        }),
      onRepositoryChange(file, refresh),
    ];
    panel.onDidDispose(() => {
      clearTimeout(update);
      this.panels.delete(panel);
      vscode.Disposable.from(...subscriptions).dispose();
    });
    webview.html = pageHtml(webview, this.extensionUri, "diff.js");
  }
}

async function read({ original, modified }: Pair): Promise<DiffTexts> {
  const [a, b] = await Promise.all([original, modified].map((uri) => vscode.workspace.openTextDocument(uri)));
  return { original: a!.getText(), modified: b!.getText() };
}
