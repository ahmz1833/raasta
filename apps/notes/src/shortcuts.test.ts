import { expect, test } from "vitest";
import { COMMAND_KEYS, MODE_KEYS } from "../../../packages/core/src/keymap";

test("Notes shortcuts leave editor commands and mode switches available", () => {
  const editorKeys = [...Object.values(COMMAND_KEYS).flat(), ...Object.keys(MODE_KEYS)];
  expect(editorKeys).not.toContain("Mod-p");
  expect(editorKeys).not.toContain("Mod-Alt-v");
});
