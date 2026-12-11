import type { CommandId, EditorMode } from "./types.js";

/**
 * Canonical shortcuts shared by both engines so muscle memory survives mode switches.
 * Syntax follows ProseMirror/CodeMirror (`Mod` = Ctrl on Linux/Windows, Cmd on macOS).
 */
export const COMMAND_KEYS: Partial<Record<CommandId, string[]>> = {
  undo: ["Mod-z"],
  redo: ["Mod-Shift-z", "Mod-y"],
  bold: ["Mod-b"],
  italic: ["Mod-i"],
  strike: ["Mod-Shift-x"],
  code: ["Mod-e"],
  link: ["Mod-k"],
  paragraph: ["Mod-Alt-0"],
  bulletList: ["Mod-Shift-8"],
  orderedList: ["Mod-Shift-7"],
  taskList: ["Mod-Shift-9"],
  blockquote: ["Mod-Shift-."],
  codeBlock: ["Mod-Alt-c"],
  mathBlock: ["Mod-Alt-m"],
  inlineMath: ["Mod-Shift-m"],
  // Shift-Space is the ISIRI 9147 ZWNJ key; Mod-Shift-2 matches the Windows Persian layout habit.
  insertZwnj: ["Shift-Space", "Mod-Shift-2"],
  toggleDir: ["Mod-Shift-d"],
  toggleInvisibles: ["Mod-Shift-i"],
  clearFormatting: ["Mod-\\"],
};

/** `Mod-Alt-1` … `Mod-Alt-6`. */
export const HEADING_KEY_PREFIX = "Mod-Alt-";

export const MODE_KEYS: Record<string, EditorMode | "toggle-source"> = {
  "Mod-/": "toggle-source",
  "Mod-Alt-p": "split",
};
