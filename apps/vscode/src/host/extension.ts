import * as vscode from "vscode";
import { DIFF_TYPE, isMarkdown, RaastaDiffs } from "./diff-panel.js";
import { DiffTabs } from "./diff-tabs.js";
import { RaastaEditorProvider, VIEW_TYPE } from "./editor-provider.js";
import { PREVIEW_TYPE, RaastaPreviewProvider } from "./preview-provider.js";

const activeTab = () => vscode.window.tabGroups.activeTabGroup.activeTab;

/** The file of a tab, whichever editor shows it. */
function fileOf(tab: vscode.Tab | undefined): vscode.Uri | undefined {
  const input = tab?.input;
  return input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? input.uri : undefined;
}

/** Show a file in another editor. In the active tab this replaces the editor and keeps unsaved changes. */
async function openWith(provider: RaastaEditorProvider, viewType: string, uri = fileOf(activeTab())): Promise<void> {
  if (!uri) return;
  await provider.settle(uri);
  if (fileOf(activeTab())?.toString() === uri.toString())
    // `vscode.openWith` would add a second tab, and closing the first one asks about unsaved changes.
    await vscode.commands.executeCommand("reopenActiveEditorWith", viewType);
  else await vscode.commands.executeCommand("vscode.openWith", uri, viewType);
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new RaastaEditorProvider(context.extensionUri);
  const previews = new RaastaPreviewProvider(context.extensionUri);
  const options = (enableFindWidget: boolean) => ({
    supportsMultipleEditorsPerDocument: true,
    // Rebuilding a hidden tab takes several hundred milliseconds and loses the scroll position.
    webviewOptions: { retainContextWhenHidden: true, enableFindWidget },
  });
  const diffs = new RaastaDiffs(context.extensionUri, (uri) => provider.settle(uri));
  const tabs = new DiffTabs(diffs);
  context.subscriptions.push(
    provider,
    tabs,
    vscode.window.registerWebviewPanelSerializer(DIFF_TYPE, diffs),
    vscode.commands.registerCommand("raasta.showChanges", (uri?: vscode.Uri) =>
      diffs.show(activeTab()?.input, uri ?? fileOf(activeTab())),
    ),
    vscode.commands.registerCommand("raasta.showTextDiff", () => diffs.showText()),
    vscode.commands.registerCommand("raasta.expandAllUnchanged", () => diffs.foldAll("expand")),
    vscode.commands.registerCommand("raasta.collapseAllUnchanged", () => diffs.foldAll("collapse")),
    // The editor has its own find box, which can also replace.
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      tabs.editor((document, panel) => provider.open(document, panel)),
      options(false),
    ),
    vscode.window.registerCustomEditorProvider(
      PREVIEW_TYPE,
      tabs.editor((document, panel) => previews.open(document, panel)),
      options(true),
    ),
    vscode.commands.registerCommand("raasta.openInTextEditor", (uri?: vscode.Uri) =>
      openWith(provider, "default", uri),
    ),
    vscode.commands.registerCommand("raasta.openInRaasta", (uri?: vscode.Uri) =>
      // The button of a Changes tab passes the address of its page, not of a file.
      openWith(provider, VIEW_TYPE, uri && isMarkdown(uri) ? uri : (diffs.activeFile() ?? uri)),
    ),
    vscode.commands.registerCommand("raasta.openPreview", (uri?: vscode.Uri) => openWith(provider, PREVIEW_TYPE, uri)),
  );
}
