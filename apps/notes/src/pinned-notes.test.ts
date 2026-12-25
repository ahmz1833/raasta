import { expect, test } from "vitest";
import { replacePinnedNoteId, togglePinnedNote } from "./pinned-notes";

test("toggles pinned note ids without duplicates", () => {
  expect(togglePinnedNote([], "a")).toEqual(["a"]);
  expect(togglePinnedNote(["a"], "b")).toEqual(["a", "b"]);
  expect(togglePinnedNote(["a", "b"], "a")).toEqual(["b"]);
  expect(togglePinnedNote(["a"], "")).toEqual(["a"]);
});

test("replaces pinned note id when a local file moves", () => {
  expect(replacePinnedNoteId(["a", "b"], "a", "folder/a")).toEqual(["folder/a", "b"]);
  expect(replacePinnedNoteId(["a", "b"], "c", "folder/c")).toEqual(["a", "b"]);
  expect(replacePinnedNoteId(["a", "folder/a"], "a", "folder/a")).toEqual(["folder/a"]);
});
