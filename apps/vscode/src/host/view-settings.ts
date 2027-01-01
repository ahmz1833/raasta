import * as vscode from "vscode";
import type { DiffContextSettings, DiffLayout, ViewChange, ViewSettings } from "../shared/protocol.js";
import { parseViewSettings, PREVIEW_SETTINGS, VIEW_SETTINGS } from "../shared/view-settings.js";

export { PREVIEW_SETTINGS, VIEW_SETTINGS };
export const DIFF_CONTEXT_SETTINGS = ["diffContext", "diffCollapseUnchanged"] as const;

export function readView(): ViewSettings {
  const settings = vscode.workspace.getConfiguration("raasta");
  return parseViewSettings((name) => settings.get<unknown>(name));
}

export const readDiffLayout = (): DiffLayout =>
  vscode.workspace.getConfiguration("raasta").get<unknown>("diffLayout") === "split" ? "split" : "unified";

export function readDiffContext(): DiffContextSettings {
  const settings = vscode.workspace.getConfiguration("raasta");
  const raw = settings.get<unknown>("diffContext");
  const context = typeof raw === "number" && Number.isFinite(raw) ? Math.min(50, Math.max(0, Math.floor(raw))) : 2;
  const collapseUnchanged = settings.get<unknown>("diffCollapseUnchanged") !== false;
  return { context, collapseUnchanged };
}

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
