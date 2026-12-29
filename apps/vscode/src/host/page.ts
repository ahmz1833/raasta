import { randomBytes } from "node:crypto";
import type { Locale } from "@raasta/editor";
import * as vscode from "vscode";
import { message } from "../shared/messages.js";
import type { AnchorMessage, PageBases } from "../shared/protocol.js";
import { folderOf, resolveLink } from "./links.js";

export function interfaceLocale(): Locale {
  const setting = vscode.workspace.getConfiguration("raasta").get<string>("interfaceLanguage", "auto");
  const language = setting === "auto" ? vscode.env.language : setting;
  return /^fa\b/i.test(language) ? "fa" : "en";
}

export function nameOf(uri: vscode.Uri): string {
  return uri.path.slice(uri.path.lastIndexOf("/") + 1);
}

export function formatOf(uri: vscode.Uri): "md" | "mdx" {
  return /\.mdx$/i.test(uri.path) ? "mdx" : "md";
}

const assetsOf = (extension: vscode.Uri) => vscode.Uri.joinPath(extension, "dist", "webview");

/** Let a webview read the extension's files and the images that a document may show. */
export function preparePage(webview: vscode.Webview, extension: vscode.Uri, document: vscode.Uri): PageBases {
  const folder = vscode.Uri.joinPath(document, "..");
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document)?.uri ?? folder;
  const roots = [assetsOf(extension), ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri)];
  if (document.scheme !== "untitled") roots.push(folder);
  webview.options = { enableScripts: true, localResourceRoots: roots };
  return {
    documentBase: webview.asWebviewUri(folder).toString(),
    workspaceBase: webview.asWebviewUri(workspaceFolder).toString(),
  };
}

export function pageHtml(webview: vscode.Webview, extension: vscode.Uri, script: string): string {
  const nonce = randomBytes(18).toString("base64");
  const url = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(assetsOf(extension), file)).toString();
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
  <body class="raasta-page">
    <div id="root"></div>
    <script type="module" nonce="${nonce}" src="${url(script)}"></script>
  </body>
</html>`;
}

interface LinkablePage {
  uri: vscode.Uri;
  panel: vscode.WebviewPanel;
  ready: Promise<void>;
}

const linkablePages = new Set<LinkablePage>();

/** Let links scroll a page to a heading. Call `ready` once the page has its document. */
export function linkablePage(uri: vscode.Uri, panel: vscode.WebviewPanel): vscode.Disposable & { ready(): void } {
  let ready!: () => void;
  const page = { uri, panel, ready: new Promise<void>((resolve) => (ready = resolve)) };
  linkablePages.add(page);
  return { ready, dispose: () => void linkablePages.delete(page) };
}

/** Open a link of a document. `markdownEditor` is the editor for other Markdown files, instead of the default one. */
export async function openLink(href: string, document: vscode.Uri, markdownEditor?: string): Promise<void> {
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
  if (info.type & vscode.FileType.Directory) await vscode.commands.executeCommand("revealInExplorer", uri);
  else if (markdownEditor && /\.mdx?$/i.test(uri.path))
    await vscode.commands.executeCommand("vscode.openWith", uri, markdownEditor);
  else await vscode.commands.executeCommand("vscode.open", uri);
  if (!target.anchor) return;
  // The file may be open in other tabs too, or have opened in a text editor.
  const page = [...linkablePages].find((p) => p.panel.active && p.uri.toString() === uri.toString());
  if (!page) return;
  await page.ready;
  void page.panel.webview.postMessage({ type: "anchor", href: target.anchor } satisfies AnchorMessage);
}
