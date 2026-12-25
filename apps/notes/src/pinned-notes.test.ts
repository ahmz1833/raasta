import { afterEach, expect, test, vi } from "vitest";
import {
  readPinnedNotes,
  remapPinnedNoteId,
  replacePinnedNoteId,
  subscribePinnedNotes,
  togglePinnedNote,
  writePinnedNotes,
} from "./pinned-notes";

afterEach(() => vi.unstubAllGlobals());

test("toggles pinned note ids without duplicates", () => {
  expect(togglePinnedNote([], "a")).toEqual(["a"]);
  expect(togglePinnedNote(["a"], "b")).toEqual(["a", "b"]);
  expect(togglePinnedNote(["a", "b"], "a")).toEqual(["b"]);
  expect(togglePinnedNote(["a"], "")).toEqual(["a"]);
});

test("replaces pinned note id when a local file moves or renames", () => {
  expect(replacePinnedNoteId(["a", "b"], "a", "folder/a")).toEqual(["folder/a", "b"]);
  expect(replacePinnedNoteId(["a", "b"], "c", "folder/c")).toEqual(["a", "b"]);
  expect(replacePinnedNoteId(["a", "folder/a"], "a", "folder/a")).toEqual(["folder/a"]);
  expect(replacePinnedNoteId(["Original.md", "Other.md"], "Original.md", "original.md")).toEqual([
    "original.md",
    "Other.md",
  ]);
});

test("remaps pinned note id in storage and notifies subscribers", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  });

  const seen: string[][] = [];
  const unsubscribe = subscribePinnedNotes("ws-1", (ids) => seen.push(ids));
  writePinnedNotes("ws-1", ["Original.md", "Other.md"]);
  expect(remapPinnedNoteId("ws-1", "Original.md", "original.md")).toEqual(["original.md", "Other.md"]);
  expect(readPinnedNotes("ws-1")).toEqual(["original.md", "Other.md"]);
  // Unchanged or absent id does not emit duplicate updates
  expect(remapPinnedNoteId("ws-1", "Missing.md", "Moved.md")).toEqual(["original.md", "Other.md"]);
  expect(seen).toEqual([
    ["Original.md", "Other.md"],
    ["original.md", "Other.md"],
  ]);
  unsubscribe();
  remapPinnedNoteId("ws-1", "original.md", "Folder/original.md");
  expect(seen).toHaveLength(2);
  expect(readPinnedNotes("ws-1")).toEqual(["Folder/original.md", "Other.md"]);
});
