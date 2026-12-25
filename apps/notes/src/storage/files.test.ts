import { afterEach, describe, expect, it, vi } from "vitest";
import { fileStore, restoreRaw } from "./files";

afterEach(() => vi.unstubAllGlobals());

function stubLocks() {
  vi.stubGlobal("navigator", {
    locks: { request: (_name: string, action: () => Promise<unknown>) => action() },
  });
}

function createMemoryFs(options?: { caseInsensitive?: boolean }) {
  const caseInsensitive = !!options?.caseInsensitive;
  const dirs = new Map<string, MemoryDir>();

  class MemoryFile {
    readonly kind = "file" as const;
    private modified = Date.now();
    constructor(
      public name: string,
      public text: string,
      public deleted = false,
    ) {}
    async getFile() {
      if (this.deleted) throw new DOMException("Missing", "NotFoundError");
      return new File([this.text], this.name, { lastModified: this.modified });
    }
    async isSameEntry(other: FileSystemHandle) {
      return (this as unknown) === (other as unknown);
    }
    async createWritable() {
      const target = this;
      let pending: string | null = null;
      return {
        async write(data: string | Uint8Array) {
          pending = typeof data === "string" ? data : new TextDecoder().decode(data);
        },
        async close() {
          if (pending !== null) {
            target.text = pending;
            target.modified = Date.now();
          }
        },
        async abort() {
          pending = null;
        },
      };
    }
  }

  class MemoryDir {
    readonly kind = "directory" as const;
    readonly files = new Map<string, MemoryFile>();
    readonly subdirs = new Map<string, MemoryDir>();
    constructor(public name: string) {}
    private findFileKey(name: string) {
      if (this.files.has(name)) return name;
      if (!caseInsensitive) return undefined;
      const lower = name.toLowerCase();
      for (const k of this.files.keys()) if (k.toLowerCase() === lower) return k;
      return undefined;
    }
    private findDirKey(name: string) {
      if (this.subdirs.has(name)) return name;
      if (!caseInsensitive) return undefined;
      const lower = name.toLowerCase();
      for (const k of this.subdirs.keys()) if (k.toLowerCase() === lower) return k;
      return undefined;
    }
    async *keys() {
      for (const k of this.subdirs.keys()) yield k;
      for (const k of this.files.keys()) yield k;
    }
    async *values() {
      for (const d of this.subdirs.values()) yield d;
      for (const f of this.files.values()) yield f;
    }
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      const existingKey = this.findFileKey(name);
      if (existingKey !== undefined) return this.files.get(existingKey)!;
      if (!opts?.create) throw new DOMException("Missing", "NotFoundError");
      const file = new MemoryFile(name, "");
      this.files.set(name, file);
      return file;
    }
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      const existingKey = this.findDirKey(name);
      if (existingKey !== undefined) return this.subdirs.get(existingKey)!;
      if (!opts?.create) throw new DOMException("Missing", "NotFoundError");
      const dir = new MemoryDir(name);
      this.subdirs.set(name, dir);
      return dir;
    }
    async removeEntry(name: string) {
      const fileKey = this.findFileKey(name);
      if (fileKey !== undefined) {
        const file = this.files.get(fileKey)!;
        file.deleted = true;
        this.files.delete(fileKey);
        return;
      }
      const dirKey = this.findDirKey(name);
      if (dirKey !== undefined) {
        this.subdirs.delete(dirKey);
        return;
      }
      throw new DOMException("Missing", "NotFoundError");
    }
    seed(name: string, content: string) {
      const f = new MemoryFile(name, content);
      this.files.set(name, f);
      return f;
    }
    snapshot() {
      const out: Record<string, string> = {};
      for (const [k, f] of this.files.entries()) out[k] = f.text;
      return out;
    }
  }

  const root = new MemoryDir("Vault");
  dirs.set("", root);
  return { root, handle: root as unknown as FileSystemDirectoryHandle };
}

it("skips unreadable and invalid UTF-8 Markdown files and reports their relative paths", async () => {
  stubLocks();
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

describe("restoreRaw", () => {
  it("preserves exact raw bytes when normalized content is unchanged", () => {
    const raw = "\uFEFFline1\r\nline2\nline3\r\n";
    expect(restoreRaw(raw, "line1\nline2\nline3\n")).toBe(raw);
  });

  it("preserves BOM and mixed LF/CRLF when editing one or multiple lines", () => {
    expect(restoreRaw("\uFEFFa\r\nb\nc\r\n", "a\nB\nc\n")).toBe("\uFEFFa\r\nB\nc\r\n");
    expect(restoreRaw("\uFEFFa\r\nb\nc\r\nd\ne", "A\nb\nc\nD\ne")).toBe("\uFEFFA\r\nb\nc\r\nD\ne");
  });

  it("uses majority line ending for newly inserted lines while preserving neighbors", () => {
    expect(restoreRaw("a\r\nb\r\nc\n", "a\nb\nNEW\nc\n")).toBe("a\r\nb\r\nNEW\r\nc\n");
    expect(restoreRaw("a\r\nb\nc\nd\n", "a\nNEW\nb\nc\nd\n")).toBe("a\r\nNEW\nb\nc\nd\n");
  });

  it("preserves pure CRLF, pure LF, and avoids double BOM or CRCRLF", () => {
    expect(restoreRaw("\uFEFFa\r\nb\r\n", "a\nb\nc\n")).toBe("\uFEFFa\r\nb\r\nc\r\n");
    expect(restoreRaw("\uFEFFa\nb\n", "a\nB\n")).toBe("\uFEFFa\nB\n");
    expect(restoreRaw("\uFEFFa\r\nb\n", "\uFEFFa\r\nB\n")).toBe("\uFEFFa\r\nB\n");
    expect(restoreRaw("\uFEFF", "hello")).toBe("\uFEFFhello");
  });

  it("handles adding and removing trailing newlines on mixed files", () => {
    expect(restoreRaw("\uFEFFa\r\nb\nc", "a\nb\nc\n")).toBe("\uFEFFa\r\nb\nc\n");
    expect(restoreRaw("\uFEFFa\r\nb\nc\n", "a\nb\nc")).toBe("\uFEFFa\r\nb\nc");
  });
});

describe("fileStore line endings, tags, rename and move", () => {
  it("preserves BOM and mixed LF/CRLF across save and tag edits", async () => {
    stubLocks();
    const fs = createMemoryFs();
    const initial = '\uFEFF---\r\ntags: ["one"]\r\n---\r\nalpha\nbeta\r\ngamma\n';
    fs.root.seed("Mixed.md", initial);
    const store = fileStore(fs.handle);
    const snap = await store.refresh();
    const note = snap.notes[0]!;

    const rev = await store.save(note.id, note.revision, note.title, note.content.replace("alpha", "ALPHA"));
    expect(typeof rev).toBe("number");
    expect(fs.root.snapshot()["Mixed.md"]).toBe('\uFEFF---\r\ntags: ["one"]\r\n---\r\nALPHA\nbeta\r\ngamma\n');

    await store.tag(note.id, "two", true);
    expect(fs.root.snapshot()["Mixed.md"]).toBe('\uFEFF---\r\ntags:  ["one","two"]\r\n---\r\nALPHA\nbeta\r\ngamma\n');
  });

  it("supports case-only rename on a case-insensitive filesystem without data loss or temp files", async () => {
    stubLocks();
    const fs = createMemoryFs({ caseInsensitive: true });
    const content = "\uFEFFfirst\r\nsecond\n";
    fs.root.seed("Original.markdown", content);
    fs.root.seed("Other.markdown", "other");
    const store = fileStore(fs.handle);
    const snap = await store.refresh();
    const note = snap.notes.find((n) => n.id === "Original.markdown")!;

    const renamed = await store.rename!(note, "original");
    expect(renamed.id).toBe("original.markdown");
    expect(renamed.title).toBe("original");
    expect(fs.root.snapshot()).toEqual({
      "original.markdown": content,
      "Other.markdown": "other",
    });
  });

  it("supports case-only rename on a case-sensitive filesystem", async () => {
    stubLocks();
    const fs = createMemoryFs({ caseInsensitive: false });
    fs.root.seed("Original.markdown", "body");
    const store = fileStore(fs.handle);
    const snap = await store.refresh();
    const renamed = await store.rename!(snap.notes[0]!, "ORIGINAL");
    expect(renamed.id).toBe("ORIGINAL.markdown");
    expect(fs.root.snapshot()).toEqual({ "ORIGINAL.markdown": "body" });
  });

  it("refuses case-only rename when another entry collides case-insensitively", async () => {
    stubLocks();
    const fs = createMemoryFs({ caseInsensitive: false });
    fs.root.seed("Original.markdown", "from original");
    fs.root.seed("original.markdown", "unrelated file");
    const store = fileStore(fs.handle);
    const snap = await store.refresh();
    const note = snap.notes.find((n) => n.id === "Original.markdown")!;

    await expect(store.rename!(note, "original")).rejects.toThrow("That name is already in use.");
    await expect(store.rename!(note, "ORIGINAL")).rejects.toThrow("That name is already in use.");
    expect(fs.root.snapshot()).toEqual({
      "Original.markdown": "from original",
      "original.markdown": "unrelated file",
    });
  });

  it("refuses rename onto an existing unrelated note", async () => {
    stubLocks();
    const fs = createMemoryFs({ caseInsensitive: true });
    fs.root.seed("Original.markdown", "original body");
    fs.root.seed("Other.markdown", "other body");
    const store = fileStore(fs.handle);
    const snap = await store.refresh();
    const note = snap.notes.find((n) => n.id === "Original.markdown")!;

    await expect(store.rename!(note, "Other")).rejects.toThrow("That name is already in use.");
    await expect(store.rename!(note, "other")).rejects.toThrow("That name is already in use.");
    expect(fs.root.snapshot()).toEqual({
      "Original.markdown": "original body",
      "Other.markdown": "other body",
    });
  });

  it("rolls back original file if recreating target fails during case-only rename", async () => {
    stubLocks();
    const fs = createMemoryFs({ caseInsensitive: true });
    fs.root.seed("Original.markdown", "keep me safe");
    const origGetFileHandle = fs.root.getFileHandle.bind(fs.root);
    let injected = false;
    fs.root.getFileHandle = async (name: string, opts?: { create?: boolean }) => {
      if (name === "original.markdown" && opts?.create && !injected) {
        injected = true;
        throw new Error("Simulated write failure");
      }
      return origGetFileHandle(name, opts);
    };
    const store = fileStore(fs.handle);
    const snap = await store.refresh();

    await expect(store.rename!(snap.notes[0]!, "original")).rejects.toThrow("Simulated write failure");
    expect(fs.root.snapshot()).toEqual({ "Original.markdown": "keep me safe" });
  });

  it("treats moving a note into its current folder as a no-op", async () => {
    stubLocks();
    const fs = createMemoryFs();
    fs.root.seed("Note.md", "hello");
    const store = fileStore(fs.handle);
    await store.refresh();

    expect(await store.move("Note.md", "")).toBe("Note.md");
    expect(fs.root.snapshot()).toEqual({ "Note.md": "hello" });
  });
});
