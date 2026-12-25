import { expect, test } from "vitest";
import { linkedNote } from "./note-links";

const folders = [{ id: "folder", name: "Work" }];
const first = { id: "Work/a.md", folderId: "folder", title: "a", createdAt: 0, updatedAt: 0, revision: 0, content: "" };
const next = { ...first, id: "Other file.markdown", folderId: "", title: "Other file" };
const snapshot = { folders, notes: [first, next] };

test.each([true, false])("relative paths stay within the workspace (browser=%s)", (browser) => {
  expect(linkedNote("../Other%20file.markdown#heading", first, snapshot, browser)).toBe(next);
  expect(linkedNote("/Work/a.md", next, snapshot, browser)).toBe(first);
  for (const bad of ["../../Other%20file.markdown", "%ZZ.md", "//host/a.md", "../Work%2Fa.md", "missing.md"])
    expect(linkedNote(bad, first, snapshot, browser)).toBeUndefined();
});

test("ambiguous browser titles never choose a note arbitrarily", () => {
  expect(linkedNote("a.md", first, { folders, notes: [first, { ...first, id: "duplicate" }] }, true)).toBeUndefined();
});
