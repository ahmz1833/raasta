import { persian } from "../fixtures/persian";
import { expect, test } from "vitest";
import { cleanName, flattenFolderTree, matches } from "./organization";

const note = { id: "1", title: "Intro", content: "Hello", revision: 0, createdAt: 1, updatedAt: 1 };

test("existing notes remain visible as unfiled", () => {
  expect(matches(note, { folder: "", query: "" })).toBe(true);
  expect(matches(note, { folder: "work", query: "" })).toBe(false);
});
test("combine folder, tag and free text search", () => {
  const tagged = { ...note, folderId: "work", tags: ["notes", persian.hello] };
  const scope = { folder: "work", tag: persian.hello, query: " #NOTES " };
  expect(matches(tagged, scope)).toBe(true);
  expect(matches(tagged, { ...scope, tag: "other" })).toBe(false);
  expect(matches(tagged, { ...scope, folder: "" })).toBe(false);
});
test("normalize tags and reject blank or path-like names", () => {
  expect(cleanName(" #Daily ", true)).toBe("daily");
  expect(cleanName(persian.home, true)).toBe(persian.home);
  for (const name of ["..", "a/b", " ", "#"]) expect(() => cleanName(name, true)).toThrow();
});
test("flattenFolderTree orders children under parents with depth", () => {
  const flat = flattenFolderTree([
    { id: "c", name: "Deep", parentId: "b" },
    { id: "b", name: "Docs", parentId: "a" },
    { id: "z", name: "Zeta" },
    { id: "a", name: "Alpha" },
  ]);
  expect(flat.map((item) => [item.folder.id, item.depth])).toEqual([
    ["a", 0],
    ["b", 1],
    ["c", 2],
    ["z", 0],
  ]);
});
