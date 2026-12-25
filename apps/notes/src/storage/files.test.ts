import { afterEach, expect, it, vi } from "vitest";
import { fileStore } from "./files";

afterEach(() => vi.unstubAllGlobals());

it("skips unreadable and invalid UTF-8 Markdown files and reports their relative paths", async () => {
  vi.stubGlobal("navigator", {
    locks: { request: (_name: string, action: () => Promise<unknown>) => action() },
  });
  const file = (name: string, getFile: () => Promise<File>) => ({
    kind: "file" as const,
    name,
    getFile,
  });
  const good = file("Daily.md", async () => new File(["Readable"], "Daily.md"));
  const denied = file("Denied.md", async () => {
    throw new DOMException("Denied", "NotReadableError");
  });
  const invalid = file("Invalid.markdown", async () => new File([new Uint8Array([0xff])], "Invalid.markdown"));
  let includeInvalid = true;
  const nested = {
    kind: "directory",
    name: "Archive",
    async *values() {
      if (includeInvalid) yield invalid;
      yield good;
    },
  };
  const root = {
    kind: "directory",
    name: "Vault",
    async *values() {
      yield denied;
      yield nested;
    },
  };
  const store = fileStore(root as unknown as FileSystemDirectoryHandle);

  const snapshot = await store.refresh();
  expect(snapshot.notes.map((note) => [note.id, note.content])).toEqual([["Archive/Daily.md", "Readable"]]);
  expect(snapshot.skippedFiles).toEqual(["Archive/Invalid.markdown", "Denied.md"]);

  includeInvalid = false;
  expect((await store.refresh()).skippedFiles).toEqual(["Denied.md"]);
  await expect(fileStore(denied as FileSystemFileHandle).refresh()).rejects.toThrow("Denied");
});
