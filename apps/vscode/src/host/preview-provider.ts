import * as vscode from "vscode";
import { parseWebviewMessage, type PreviewMessage } from "../shared/protocol.js";
import { formatOf, interfaceLocale, linkablePage, openLink, pageHtml, preparePage } from "./page.js";
import { loadSyntaxColors } from "./theme.js";
import { PREVIEW_SETTINGS, readView } from "./view-settings.js";

export const PREVIEW_TYPE = "raasta.preview";

/** Typing changes the document many times per second, and each message carries all of its text. */
const UPDATE_DELAY_MS = 50;

/** Shows a document as Raasta renders it. It never changes the document. */
export class RaastaPreviewProvider {
  constructor(private readonly extensionUri: vscode.Uri) {}

  open(document: vscode.TextDocument, panel: vscode.WebviewPanel): vscode.Disposable {
    const { webview } = panel;
    const bases = preparePage(webview, this.extensionUri, document.uri);
    const post = (m: PreviewMessage) => void webview.postMessage(m);
    let update: ReturnType<typeof setTimeout> | undefined;

    const showOutline = () =>
      vscode.workspace.getConfiguration("raasta", document.uri).get("preview.showOutline") === true;
    const page = linkablePage(document.uri, panel);
    const subscriptions = [
      page,
      webview.onDidReceiveMessage(async (raw: unknown) => {
        const m = parseWebviewMessage(raw);
        switch (m?.type) {
          case "ready":
            post({
              type: "init",
              text: document.getText(),
              format: formatOf(document.uri),
              locale: interfaceLocale(),
              view: readView(),
              showOutline: showOutline(),
              ...bases,
            });
            return page.ready();
          case "theme":
            return post({ type: "syntax", themeId: m.id, colors: await loadSyntaxColors(m.id) });
          case "openLink":
            return openLink(m.href, document.uri, PREVIEW_TYPE);
        }
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document !== document || !e.contentChanges.length) return;
        update ??= setTimeout(() => {
          update = undefined;
          post({ type: "text", text: document.getText() });
        }, UPDATE_DELAY_MS);
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("raasta.preview.showOutline", document.uri))
          post({ type: "outline", visible: showOutline() });
        if (e.affectsConfiguration("raasta.interfaceLanguage")) post({ type: "locale", locale: interfaceLocale() });
        if (PREVIEW_SETTINGS.some((name) => e.affectsConfiguration(`raasta.${name}`)))
          post({ type: "view", view: readView() });
      }),
    ];
    webview.html = pageHtml(webview, this.extensionUri, "preview.js");
    return new vscode.Disposable(() => {
      clearTimeout(update);
      vscode.Disposable.from(...subscriptions).dispose();
    });
  }
}
