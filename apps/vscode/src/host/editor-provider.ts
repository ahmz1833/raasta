import { randomBytes } from "node:crypto";
import { stat } from "node:fs/promises";
import type { EditorMode, Locale } from "@raasta/editor";
import * as vscode from "vscode";
import { message } from "../shared/messages.js";
import { parseWebviewMessage, type HostMessage, type WebviewMessage } from "../shared/protocol.js";
import type { SyncClientHandle } from "../shared/sync-server.js";
import { DocumentSession } from "./document-session.js";
import { imageFileName, markdownPath, numbered } from "./images.js";
import { folderOf, resolveLink } from "./links.js";
import { loadSyntaxColors } from "./theme.js";
import { readView, saveView, VIEW_SETTINGS } from "./view-settings.js";

export const VIEW_TYPE = "raasta.editor";

/** Matches `maxFileSize` in package.json, which VS Code only honors since 1.150. */
const LARGE_FILE_BYTES = 512_000;
/** VS Code gives all save participants together about 1.5 s. */
const FLUSH_TIMEOUT_MS = 800;

const MODES: Record<string, EditorMode> = { split: "split", visual: "wysiwyg", source: "source" };

export function interfaceLocale(): Locale {
  const setting = vscode.workspace.getConfiguration("raasta").get<string>("interfaceLanguage", "auto");
  const language = setting === "auto" ? vscode.env.language : setting;
  return /^fa\b/i.test(language) ? "fa" : "en";
}

interface Client extends SyncClientHandle {
  readonly panel: vscode.WebviewPanel;
  post(message: HostMessage): void;
}

export class RaastaEditorProvider implements vscode.CustomTextEditorProvider, vscode.Disposable {
  private readonly sessions = new Map<string, DocumentSession>();
  private readonly clients = new Map<DocumentSession, Set<Client>>();
  private readonly flushes = new Map<number, () => void>();
  private readonly subscriptions: vscode.Disposable[];
  private flushId = 0;

  constructor(private readonly extensionUri: vscode.Uri) {
    this.subscriptions = [
      vscode.workspace.onDidChangeTextDocument((e) => this.sessions.get(e.document.uri.toString())?.documentChanged(e)),
      vscode.workspace.onWillSaveTextDocument((e) => {
        const session = this.sessions.get(e.document.uri.toString());
        // The edits are applied by the time this resolves, so none are returned.
        if (session) e.waitUntil(this.flush(session).then(() => []));
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("raasta.interfaceLanguage"))
          this.broadcast({ type: "locale", locale: interfaceLocale() });
        if (VIEW_SETTINGS.some((name) => e.affectsConfiguration(`raasta.${name}`)))
          this.broadcast({ type: "view", view: readView() });
      }),
    ];
  }

  dispose(): void {
    vscode.Disposable.from(...this.subscriptions).dispose();
  }

  private broadcast(m: HostMessage): void {
    for (const set of this.clients.values()) for (const client of set) client.post(m);
  }

  async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): Promise<void> {
    const session = this.sessionFor(document);
    const clients = this.clients.get(session)!;
    const client: Client = { panel, post: (m) => void panel.webview.postMessage(m) };
    clients.add(client);

    const { webview } = panel;
    const folder = vscode.Uri.joinPath(document.uri, "..");
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri ?? null;
    const assets = vscode.Uri.joinPath(this.extensionUri, "dist", "webview");
    const roots = [assets, ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri)];
    if (document.uri.scheme !== "untitled") roots.push(folder);
    webview.options = { enableScripts: true, localResourceRoots: roots };

    webview.onDidReceiveMessage(async (raw: unknown) => {
      const m = parseWebviewMessage(raw);
      if (!m) return;
      if (m.type !== "ready") return this.receive(session, client, m);
      const readOnly = await isReadOnly(document);
      // Joining and reading the text happen together, so no change can fall between them.
      void session.server.enqueue(() => {
        session.server.add(client);
        client.post({
          type: "init",
          text: session.server.text.toString(),
          version: session.server.version,
          format: /\.mdx$/i.test(document.uri.path) ? "mdx" : "md",
          mode: MODES[vscode.workspace.getConfiguration("raasta").get<string>("startMode", "split")] ?? "split",
          locale: interfaceLocale(),
          view: readView(),
          readOnly,
          documentBase: webview.asWebviewUri(folder).toString(),
          workspaceBase: webview.asWebviewUri(workspaceFolder ?? folder).toString(),
        });
      });
    });
    panel.onDidDispose(() => {
      session.server.remove(client);
      clients.delete(client);
      if (clients.size) return;
      this.clients.delete(session);
      this.sessions.delete(document.uri.toString());
    });
    webview.html = pageHtml(webview, assets);
    warnAboutSize(document);
  }

  /** Move everything typed so far into the document, for a command that is about to close its editor. */
  async settle(uri: vscode.Uri): Promise<void> {
    const session = this.sessions.get(uri.toString());
    if (session) await this.flush(session);
  }

  private sessionFor(document: vscode.TextDocument): DocumentSession {
    const key = document.uri.toString();
    let session = this.sessions.get(key);
    if (!session) {
      const created: DocumentSession = new DocumentSession(
        document,
        () => [...(this.clients.get(created) ?? [])].find((c) => c.panel.active) ?? null,
        () => void vscode.window.showWarningMessage(message(interfaceLocale(), "editRefused", nameOf(document.uri))),
      );
      session = created;
      this.sessions.set(key, session);
      this.clients.set(session, new Set());
    }
    return session;
  }

  /** Wait until the document holds everything typed in its visible editors. Hidden ones sent theirs when they lost focus. */
  private async flush(session: DocumentSession): Promise<void> {
    const visible = [...(this.clients.get(session) ?? [])].filter((c) => c.panel.visible);
    await Promise.all(
      visible.map(
        (client) =>
          new Promise<void>((resolve) => {
            const id = ++this.flushId;
            const done = () => {
              clearTimeout(timer);
              this.flushes.delete(id);
              resolve();
            };
            const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
            this.flushes.set(id, done);
            client.post({ type: "flush", id });
          }),
      ),
    );
  }

  private async receive(session: DocumentSession, client: Client, m: Exclude<WebviewMessage, { type: "ready" }>) {
    switch (m.type) {
      case "push":
      case "resync":
        return session.server.receive(client, m);
      case "flushed":
        return this.flushes.get(m.id)?.();
      case "theme":
        return client.post({ type: "syntax", themeId: m.id, colors: await loadSyntaxColors(m.id) });
      case "view":
        return saveView(m.change).catch((error: unknown) => {
          void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
        });
      case "history":
        return session.undoOrRedo(client, m.command);
      case "openLink":
        return openLink(m.href, session.document.uri);
      case "saveImage":
        try {
          client.post({ type: "imageSaved", id: m.id, url: await saveImage(session.document.uri, m) });
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          client.post({ type: "imageFailed", id: m.id, message: text });
          void vscode.window.showErrorMessage(text);
        }
    }
  }
}

function nameOf(uri: vscode.Uri): string {
  return uri.path.slice(uri.path.lastIndexOf("/") + 1);
}

/** Extensions cannot ask VS Code whether an editor is read-only, so this follows the same settings. */
async function isReadOnly(document: vscode.TextDocument): Promise<boolean> {
  const { uri } = document;
  if (uri.scheme === "untitled") return false;
  if (vscode.workspace.fs.isWritableFileSystem(uri.scheme) === false) return true;
  const files = vscode.workspace.getConfiguration("files", uri);
  const listed = (key: string) =>
    Object.entries(files.get<Record<string, unknown>>(key, {})).some(
      ([pattern, on]) => on === true && vscode.languages.match({ pattern }, document) > 0,
    );
  if (listed("readonlyInclude") && !listed("readonlyExclude")) return true;
  try {
    if (((await vscode.workspace.fs.stat(uri)).permissions ?? 0) & vscode.FilePermission.Readonly) return true;
    if (uri.scheme !== "file" || !files.get("readonlyFromPermissions")) return false;
    return ((await stat(uri.fsPath)).mode & 0o222) === 0;
  } catch {
    return false;
  }
}

function warnAboutSize(document: vscode.TextDocument): void {
  const [, minor = 0] = vscode.version.split(".").map(Number);
  if (minor >= 150 || Buffer.byteLength(document.getText()) <= LARGE_FILE_BYTES) return;
  const locale = interfaceLocale();
  const open = message(locale, "openInTextEditor");
  void vscode.window.showWarningMessage(message(locale, "largeFile", nameOf(document.uri)), open).then((choice) => {
    if (choice) void vscode.commands.executeCommand("vscode.openWith", document.uri, "default");
  });
}

async function openLink(href: string, document: vscode.Uri): Promise<void> {
  const locale = interfaceLocale();
  const target = resolveLink(href, {
    documentPath: document.path,
    workspacePath: vscode.workspace.getWorkspaceFolder(document)?.uri.path ?? null,
    roots: [
      ...(vscode.workspace.workspaceFolders ?? [])
        .filter((f) => f.uri.scheme === document.scheme)
        .map((f) => f.uri.path),
      ...(document.scheme === "untitled" ? [] : [folderOf(document.path)]),
    ],
  });
  if (target.kind === "refused") {
    void vscode.window.showWarningMessage(message(locale, "linkRefused", href.slice(0, 200)));
    return;
  }
  if (target.kind === "external") {
    await vscode.env.openExternal(vscode.Uri.parse(target.url));
    return;
  }
  const uri = document.with({ path: target.path, query: "", fragment: "" });
  let info: vscode.FileStat;
  try {
    info = await vscode.workspace.fs.stat(uri);
  } catch {
    void vscode.window.showWarningMessage(message(locale, "linkMissing", target.path));
    return;
  }
  await vscode.commands.executeCommand(info.type & vscode.FileType.Directory ? "revealInExplorer" : "vscode.open", uri);
}

async function saveImage(
  document: vscode.Uri,
  image: { name: string; mime: string; data: Uint8Array },
): Promise<string> {
  const locale = interfaceLocale();
  const fileName = imageFileName(image.name, image.mime);
  if (!fileName) throw new Error(message(locale, "imageType"));
  if (document.scheme === "untitled") throw new Error(message(locale, "imageUnsaved"));
  for (let n = 0; ; n++) {
    const candidate = numbered(fileName, n);
    const uri = vscode.Uri.joinPath(document, "..", candidate);
    const taken = await vscode.workspace.fs.stat(uri).then(
      () => true,
      () => false,
    );
    if (taken) continue;
    try {
      await vscode.workspace.fs.writeFile(uri, image.data);
    } catch (error) {
      throw new Error(message(locale, "imageFailed", error instanceof Error ? error.message : String(error)));
    }
    return markdownPath(candidate);
  }
}

function pageHtml(webview: vscode.Webview, assets: vscode.Uri): string {
  const nonce = randomBytes(18).toString("base64");
  const url = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(assets, file)).toString();
  const csp = [
    "default-src 'none'",
    `script-src ${webview.cspSource} 'nonce-${nonce}'`,
    `style-src ${webview.cspSource} 'nonce-${nonce}'`,
    `font-src ${webview.cspSource} data:`,
    `img-src ${webview.cspSource} https: data: blob:`,
  ].join("; ");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="stylesheet" href="${url("page.css")}" />
    <title>Raasta</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" nonce="${nonce}" src="${url("main.js")}"></script>
  </body>
</html>`;
}
