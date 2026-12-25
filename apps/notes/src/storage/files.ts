import type { Note } from "../db";
import { cleanName, type Folder } from "../organization";
import type { Snapshot, Store } from "./store";
import { editTag, readTags } from "./tags";

export type LocalHandle = FileSystemDirectoryHandle | FileSystemFileHandle;
const markdown = /\.(md|markdown)$/i;
const conflict = "File changed on disk. Export your draft and reload from disk.";
const unsupported = "Open the containing folder to manage files.";
const ignored = (name: string) => name.startsWith(".") || name === "node_modules";
const path = (folder: string, name: string) => (folder ? folder + "/" + name : name);
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
async function read(handle: FileSystemFileHandle) {
  const file = await handle.getFile();
  return { raw: decoder.decode(await file.arrayBuffer()), modified: file.lastModified };
}

function validName(input: string) {
  const name = cleanName(input);
  if (ignored(name) || /[<>:"|?*]|\.$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name))
    throw new Error("Invalid filename.");
  return name;
}
async function available(dir: FileSystemDirectoryHandle, name: string) {
  for await (const key of dir.keys()) if (key.toLowerCase() === name.toLowerCase()) return false;
  return true;
}
async function write(handle: FileSystemFileHandle, expected: string, content: string) {
  const stream = await handle.createWritable({ mode: "exclusive" } as FileSystemCreateWritableOptions);
  try {
    if ((await read(handle)).raw !== expected) throw new Error(conflict);
    await stream.write(content);
    if ((await read(handle)).raw !== expected) throw new Error(conflict);
    await stream.close();
  } catch (e) {
    await stream.abort().catch(() => {});
    throw e;
  }
}

type Entry = { note: Note; handle: FileSystemFileHandle; raw: string };
export function fileStore(root: LocalHandle): Store {
  let files = new Map<string, Entry>();
  let dirs = new Map<string, FileSystemDirectoryHandle>();
  let skippedFiles: string[] = [];
  let version = 0;
  const listeners = new Set<(value: Snapshot) => void>();
  const folder = (id: string) => {
    const dir = dirs.get(id);
    if (!dir) throw new Error(unsupported);
    return dir;
  };
  const entry = (id: string) => {
    const file = files.get(id);
    if (!file) throw new Error(conflict);
    return file;
  };
  const iconStorageKey = `raasta-notes:folder-icons:${encodeURIComponent(root.name)}`;
  const readIconMap = (): Record<string, string> => {
    try {
      const raw = window.localStorage.getItem(iconStorageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" && v) out[k] = v;
      return out;
    } catch {
      return {};
    }
  };
  const writeIconMap = (map: Record<string, string>) => {
    try {
      if (Object.keys(map).length) window.localStorage.setItem(iconStorageKey, JSON.stringify(map));
      else window.localStorage.removeItem(iconStorageKey);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  };
  const publish = () => {
    const icons = readIconMap();
    const folders: Folder[] = [];
    for (const [id, dir] of dirs)
      if (id) {
        const entry: Folder = {
          name: dir.name,
          id,
          parentId: id.slice(0, Math.max(0, id.lastIndexOf("/"))),
        };
        if (icons[id]) entry.icon = icons[id];
        folders.push(entry);
      }
    const result = {
      folders,
      notes: [...files.values()].map((e) => e.note).sort((a, b) => b.updatedAt - a.updatedAt),
      skippedFiles,
    };
    listeners.forEach((fn) => fn(result));
    return result;
  };
  function record(handle: FileSystemFileHandle, parent: string, raw: string, modified: number) {
    const id = path(parent, handle.name);
    const prev = files.get(id);
    if (prev?.raw === raw) return { ...prev, handle };
    const note: Note = {
      id,
      folderId: parent,
      title: handle.name.replace(markdown, ""),
      content: raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"),
      tags: readTags(raw),
      updatedAt: modified,
      createdAt: modified,
      revision: ++version,
    };
    return { note, handle, raw };
  }
  async function scan() {
    const next = new Map<string, Entry>(),
      directories = new Map<string, FileSystemDirectoryHandle>();
    const skipped: string[] = [];
    async function visit(handle: LocalHandle, parent: string) {
      if (handle.kind === "file") {
        if (!markdown.test(handle.name)) return;
        const id = path(parent, handle.name);
        const data = await read(handle).catch((error: unknown) => {
          if (root.kind === "file") throw error;
          skipped.push(id);
        });
        if (data) next.set(id, record(handle, parent, data.raw, data.modified));
      } else {
        directories.set(parent, handle);
        for await (const child of handle.values()) {
          if (!ignored(child.name)) await visit(child, child.kind === "directory" ? path(parent, child.name) : parent);
        }
      }
    }
    await visit(root, "");
    files = next;
    dirs = directories;
    skippedFiles = skipped.sort();
    return publish();
  }
  // Serialize refreshes, autosaves and organization operations within this workspace.
  let queue = Promise.resolve();
  function run<T>(action: () => Promise<T>): Promise<T> {
    const result = queue.then(() => navigator.locks.request("raasta:filesystem", action));
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  async function checked(id: string) {
    const item = entry(id);
    if ((await read(item.handle)).raw !== item.raw) throw new Error(conflict);
    return item;
  }
  async function replace(item: Entry, content: string) {
    const raw =
      (item.raw.startsWith("\uFEFF") ? "\uFEFF" : "") +
      (item.raw.includes("\r\n") ? content.replace(/\r?\n/g, "\r\n") : content);
    await write(item.handle, item.raw, raw);
    const updated = record(item.handle, item.note.folderId ?? "", raw, Date.now());
    files.set(item.note.id, updated);
    publish();
    return updated.note.revision;
  }
  async function copy(dir: FileSystemDirectoryHandle, name: string, raw: string) {
    if (!(await available(dir, name))) throw new Error("That name is already in use.");
    const handle = await dir.getFileHandle(name, { create: true });
    await write(handle, "", raw);
    if ((await read(handle)).raw !== raw) throw new Error("Copy verification failed.");
    return handle;
  }
  async function transfer(item: Entry, dest: FileSystemDirectoryHandle, name: string) {
    const from = folder(item.note.folderId ?? "");
    const duplicate = await copy(dest, name, item.raw);
    await checked(item.note.id);
    const current = await from.getFileHandle(item.handle.name);
    if (!(await current.isSameEntry(item.handle))) throw new Error(conflict);
    if ((await read(duplicate)).raw !== item.raw) throw new Error("Copy verification failed.");
    await from.removeEntry(item.handle.name);
    await scan();
  }
  return {
    name: root.name,
    kind: root.kind,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: () => run(scan),
    get: (id) =>
      run(async () => {
        const item = entry(id);
        const { raw, modified } = await read(item.handle);
        const updated = record(item.handle, item.note.folderId ?? "", raw, modified);
        files.set(id, updated);
        if (item.raw !== raw) publish();
        return updated.note;
      }),
    save: (id, revision, _title, content) =>
      run(async () => {
        const item = files.get(id);
        if (!item || item.note.revision !== revision) return "conflict" as const;
        try {
          return await replace(item, content);
        } catch (e) {
          if (e instanceof Error && (e.message === conflict || e.name === "NotFoundError")) return "conflict" as const;
          throw e;
        }
      }),
    create: (title = "", content = "", parent = "", tags = []) =>
      run(async () => {
        const dir = folder(parent);
        const base = validName(title || "Untitled");
        let name = base + ".md";
        for (let i = 1; !(await available(dir, name)); i++) name = base + " " + i + ".md";
        for (const tag of tags) content = editTag(content, tag, true);
        const handle = await copy(dir, name, content);
        const item = record(handle, parent, content, Date.now());
        files.set(item.note.id, item);
        publish();
        return item.note;
      }),
    tag: (id, tag, add) =>
      run(async () => {
        const item = await checked(id);
        await replace(item, editTag(item.note.content, tag, add));
      }),
    move: (id, parent) =>
      run(async () => {
        const item = await checked(id);
        await transfer(item, folder(parent), item.handle.name);
        return path(parent, item.handle.name);
      }),
    rename: (note, title) =>
      run(async () => {
        const item = await checked(note.id),
          parent = note.folderId ?? "";
        const name = validName(title) + item.handle.name.slice(note.title.length);
        if (name !== item.handle.name) await transfer(item, folder(parent), name);
        return entry(path(parent, name)).note;
      }),
    remove: (note) =>
      run(async () => {
        const dir = folder("");
        const item = await checked(note.id);
        const trash = await dir.getDirectoryHandle(".raasta-trash", { create: true });
        await transfer(item, trash, crypto.randomUUID() + "-" + item.handle.name);
      }),
    saveFolder: (raw, id, parent = "") =>
      run(async () => {
        if (id) throw new Error("Move or rename folders in your file manager, then refresh.");
        const dir = folder(parent),
          name = validName(raw);
        if (!(await available(dir, name))) throw new Error("That folder already exists.");
        const key = path(parent, name);
        dirs.set(key, await dir.getDirectoryHandle(name, { create: true }));
        publish();
        return key;
      }),
    setFolderIcon: (id, icon) =>
      run(async () => {
        if (!id || !dirs.has(id)) throw new Error("Folder no longer exists.");
        const icons = readIconMap();
        if (icon) icons[id] = icon;
        else delete icons[id];
        writeIconMap(icons);
        publish();
      }),
    removeFolder: (id) =>
      run(async () => {
        const dir = folder(id);
        for await (const _ of dir.keys()) throw new Error("Only empty local folders can be deleted.");
        await folder(id.slice(0, Math.max(0, id.lastIndexOf("/")))).removeEntry(dir.name);
        dirs.delete(id);
        const icons = readIconMap();
        if (icons[id]) {
          delete icons[id];
          writeIconMap(icons);
        }
        publish();
      }),
  };
}
