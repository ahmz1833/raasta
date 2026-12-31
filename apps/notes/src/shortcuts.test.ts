import { expect, test } from "vitest";
import { COMMAND_KEYS, MODE_KEYS } from "../../../packages/core/src/keymap";
import { shortcuts, shortcutLabel, matchesShortcut } from "./shortcuts";

test("Notes shortcuts leave editor commands and mode switches available", () => {
  const editorKeys = [...Object.values(COMMAND_KEYS).flat(), ...Object.keys(MODE_KEYS)];
  const keys = Object.values(shortcuts).map(({ key, alt }) => (alt ? "Mod-Alt-" : "Mod-") + key.toLowerCase());
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) expect(editorKeys).not.toContain(key);
});

test("Save requires the platform modifier with no extras", () => {
  const event = { key: "s", ctrlKey: true, altKey: false } as KeyboardEvent;
  expect(matchesShortcut(event, "save", false)).toBe(true);
  expect(matchesShortcut(event, "save", true)).toBe(false);
  expect(matchesShortcut({ ...event, ctrlKey: false, metaKey: true }, "save", true)).toBe(true);
  expect(matchesShortcut({ ...event, shiftKey: true }, "save", false)).toBe(false);
  expect(shortcutLabel("reading", true, true)).toBe("Meta+Alt+V");
});
