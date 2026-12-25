import { expect, test } from "vitest";
import { canDropExplorerItem, getValidFolderTargets, parseDragItem } from "./explorer-dnd";

const folders = [
  { id: "a", name: "A" },
  { id: "b", name: "B", parentId: "a" },
  { id: "c", name: "C", parentId: "b" },
  { id: "d", name: "D" },
];

test("folder destinations exclude self, current parent and all descendants", () => {
  const targets = (id: string) => getValidFolderTargets({ kind: "folder", id }, folders, []);
  expect(targets("a")).toEqual({ includeRoot: false, folders: [folders[3]] });
  expect(targets("b")).toEqual({ includeRoot: true, folders: [folders[3]] });
});

test("ignore malformed data and missing source or destination", () => {
  expect(parseDragItem("{")).toBeNull();
  expect(parseDragItem('{"kind":"file","id":"x"}')).toBeNull();
  expect(canDropExplorerItem({ kind: "note", id: "gone" }, "a", folders, [])).toBe(false);
  expect(canDropExplorerItem({ kind: "folder", id: "a" }, "gone", folders, [])).toBe(false);
});
