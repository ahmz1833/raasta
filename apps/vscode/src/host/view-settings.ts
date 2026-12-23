import * as vscode from "vscode";
import type { DiffLayout, ViewChange, ViewSettings } from "../shared/protocol.js";

export const VIEW_SETTINGS = ["zoom", "lineSpacing", "fontFamily", "codeFontFamily", "lineNumberPosition"] as const;

export function readView(): ViewSettings {
  const settings = vscode.workspace.getConfiguration("raasta");
  // settings.json can hold anything. Raasta itself keeps numbers within their range.
  const number = (name: string, fallback: number) => {
    const value = settings.get<unknown>(name);
    return typeof value === "number" ? value : fallback;
  };
  const text = (name: string) => {
    const value = settings.get<unknown>(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const position = text("lineNumberPosition");
  return {
    zoom: number("zoom", 100) / 100,
    lineSpacing: number("lineSpacing", 0.8),
    fontFamily: text("fontFamily"),
    codeFontFamily: text("codeFontFamily"),
    lineNumberPosition: position === "left" || position === "right" ? position : "auto",
  };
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
