import * as vscode from "vscode";
import { message } from "../shared/messages.js";
import { parseWebviewMessage, type DiffContent, type DiffMessage, type DiffSide } from "../shared/protocol.js";
import { keyOf, type Pair } from "./diff-sides.js";
import { LARGE_FILE_BYTES } from "./editor-provider.js";
import { headOf, onRepositoryChange, workingFile } from "./git.js";
import { formatOf, interfaceLocale, nameOf, openLink, pageHtml, preparePage } from "./page.js";
import { loadSyntaxColors } from "./theme.js";
import {
  DIFF_CONTEXT_SETTINGS,
  PREVIEW_SETTINGS,
  readDiffContext,
  readDiffLayout,
  readView,
  saveView,
} from "./view-settings.js";

export const DIFF_TYPE = "raasta.diff";

const UPDATE_DELAY_MS = 50;

type Uris = Pair<vscode.Uri>;

/** One half of a diff, on a page of its own. */
interface Half {
  readonly side: DiffSide;
  onScroll(position: number): void;
}

export const isMarkdown = (uri: vscode.Uri) => /\.mdx?$/i.test(uri.path);
const warn = (key: Parameters<typeof message>[1], ...values: string[]) =>
  void vscode.window.showWarningMessage(message(interfaceLocale(), key, ...values));

/**
 * Tabs that show the changes in a document as Raasta renders it. They are plain webviews, because
 * VS Code lets only its own extensions replace the diff editor.
 */
export class RaastaDiffs implements vscode.WebviewPanelSerializer<unknown> {
  private readonly panels = new Map<vscode.WebviewPanel, { pair: Uris; post: (message: DiffMessage) => void }>();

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
    for (const [panel, open] of this.panels) if (keyOf(open.pair) === keyOf(pair)) return panel.reveal();
    await this.settle(pair.modified);
    const content = await read(pair);
    if (content.type === "problem") return void vscode.window.showWarningMessage(content.text);
    const title = message(interfaceLocale(), "changesTitle", nameOf(pair.modified));
    const options = { retainContextWhenHidden: true, enableFindWidget: true };
    this.fill(vscode.window.createWebviewPanel(DIFF_TYPE, title, vscode.ViewColumn.Active, options), pair);
  }

  /** Show the changes in the two panels of a diff that VS Code opened in a custom editor. */
  showSides(panels: Pair<vscode.WebviewPanel>, uris: Uris): void {
    const show = (side: DiffSide, other: DiffSide) =>
      this.connect(panels[side], uris, {
        side,
        onScroll: (position) => post[other]({ type: "scroll", position }),
      });
    const post = { original: show("original", "modified"), modified: show("modified", "original") };
  }

  /** The changes in the active tab as text. */
  async showText(): Promise<void> {
    const pair = this.active();
    if (pair) await this.openText(pair);
  }

  /** Expand or collapse all unchanged sections in the active Changes tab. */
  foldAll(action: "expand" | "collapse"): void {
    const entry = [...this.panels].find(([panel]) => panel.active)?.[1];
    entry?.post({ type: "foldAll", action });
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

  private active(): Uris | undefined {
    return [...this.panels].find(([panel]) => panel.active)?.[1].pair;
  }

  private async openText({ original, modified }: Uris): Promise<void> {
    const title = message(interfaceLocale(), "changesTitle", nameOf(modified));
    // Without `override`, the user's `workbench.diffEditorAssociations` could open the diff in Raasta again.
    await vscode.commands.executeCommand("vscode.diff", original, modified, title, { override: true });
  }

  private fill(panel: vscode.WebviewPanel, pair: Uris): void {
    panel.iconPath = new vscode.ThemeIcon("diff-single");
    panel.onDidDispose(() => this.panels.delete(panel));
    const post = this.connect(panel, pair);
    this.panels.set(panel, { pair, post });
  }

  /** Load the page into a panel and keep it up to date. Returns how to send it a message. */
  private connect(panel: vscode.WebviewPanel, pair: Uris, half?: Half): (message: DiffMessage) => void {
    const { webview } = panel;
    const file = workingFile(pair.modified);
    const bases = preparePage(webview, this.extensionUri, file);
    const post = (m: DiffMessage) => void webview.postMessage(m);
    let update: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      update ??= setTimeout(async () => {
        update = undefined;
        const content = await read(pair);
        // A deleted file keeps its last comparison on screen.
        if (content.type === "texts" || content.reason === "changesLarge") post(content);
      }, UPDATE_DELAY_MS);
    };
    const isOurs = (uri: vscode.Uri) =>
      uri.toString() === pair.modified.toString() || uri.toString() === pair.original.toString();

    const subscriptions = [
      webview.onDidReceiveMessage(async (raw: unknown) => {
        const m = parseWebviewMessage(raw);
        switch (m?.type) {
          case "ready":
            return post({
              type: "init",
              content: await read(pair),
              source: { original: pair.original.toString(), modified: pair.modified.toString() },
              format: formatOf(pair.modified),
              locale: interfaceLocale(),
              view: readView(),
              // Each half is one column of the same comparison, so that their rows line up.
              layout: half ? "split" : readDiffLayout(),
              context: readDiffContext(),
              side: half?.side,
              ...bases,
            });
          case "theme":
            return post({ type: "syntax", themeId: m.id, colors: await loadSyntaxColors(m.id) });
          case "openLink":
            return openLink(m.href, file);
          case "showSource":
            return this.openText(pair);
          case "scroll":
            return half?.onScroll(m.position);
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
        if (!half && e.affectsConfiguration("raasta.diffLayout")) post({ type: "layout", layout: readDiffLayout() });
        if (!half && DIFF_CONTEXT_SETTINGS.some((name) => e.affectsConfiguration(`raasta.${name}`)))
          post({ type: "diffContext", ...readDiffContext() });
        if (PREVIEW_SETTINGS.some((name) => e.affectsConfiguration(`raasta.${name}`)))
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
      vscode.Disposable.from(...subscriptions).dispose();
    });
    webview.html = pageHtml(webview, this.extensionUri, "diff.js");
    return post;
  }
}

type Problem = "changesLarge" | "changesUnreadable";

/** Both versions, or why they can't be compared. After a restart, the file or its repository may be gone. */
async function read({ original, modified }: Uris): Promise<DiffContent & { reason?: Problem }> {
  const problem = (reason: Problem) => {
    return { type: "problem", text: message(interfaceLocale(), reason, nameOf(modified)), reason } as const;
  };
  try {
    const documents = await Promise.all([original, modified].map((uri) => vscode.workspace.openTextDocument(uri)));
    const [a, b] = documents.map((d) => d.getText()) as [string, string];
    if (Buffer.byteLength(a) + Buffer.byteLength(b) > 2 * LARGE_FILE_BYTES) return problem("changesLarge");
    return { type: "texts", original: a, modified: b };
  } catch {
    return problem("changesUnreadable");
  }
}
