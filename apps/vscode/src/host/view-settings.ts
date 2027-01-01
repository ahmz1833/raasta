import * as vscode from "vscode";
import type { DiffLayout, ViewChange, ViewSettings } from "../shared/protocol.js";
import { parseViewSettings, PREVIEW_SETTINGS, VIEW_SETTINGS } from "../shared/view-settings.js";

export { PREVIEW_SETTINGS, VIEW_SETTINGS };

export function readView(): ViewSettings {
  const settings = vscode.workspace.getConfiguration("raasta");
  return parseViewSettings((name) => settings.get<unknown>(name));
}

export const readDiffLayout = (): DiffLayout =>
  vscode.workspace.getConfiguration("raasta").get<unknown>("diffLayout") === "split" ? "split" : "unified";

/** Save a choice from Raasta's menu where the setting already lives, or else for the user. */
export async function saveView(change: ViewChange | { diffLayout: DiffLayout }): Promise<void> {
  const settings = vscode.workspace.getConfiguration("raasta");
  for (const [name, value] of Object.entries(change)) {
    const target =
      settings.inspect(name)?.workspaceValue === undefined
        ? vscode.ConfigurationTarget.Global
        : vscode.ConfigurationTarget.Workspace;
    await settings.update(name, name === "zoom" ? Math.round(Number(value) * 100) : value, target);
  }
}
