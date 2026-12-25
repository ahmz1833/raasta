import type { Note } from "./db";

export interface Folder {
  id: string;
  parentId?: string;
  name: string;
  icon?: string;
}
export interface Scope {
  closed?: string[];
  folder?: string;
  tag?: string;
  query: string;
}
export const emptyScope: Scope = { query: "" };

export function cleanName(raw: string, tag = false) {
  const trimmed = raw.normalize().trim();
  const name = tag ? trimmed.replace(/^#+\s*/, "") : trimmed;
  if (!name || name === "." || name === ".." || /[\\/\x00-\x1f]/.test(name))
    throw new Error("Enter a name without slashes or control characters.");
  return tag ? name.toLowerCase() : name;
}

export function matches(note: Note, scope: Scope) {
  if (scope.folder !== undefined && (note.folderId ?? "") !== scope.folder) return false;
  if (scope.tag && !note.tags?.includes(scope.tag)) return false;
  return [note.title, note.content, ...(note.tags ?? []).map((t) => "#" + t)].some((value) =>
    value.toLowerCase().includes(scope.query.trim().toLowerCase()),
  );
}

// A file-backed implementation can map folder identities to directories
// and choose where to store tags without changing the controls.
export interface OrganizationStore {
  kind?: "browser" | "directory" | "file";
  saveFolder(name: string, id?: string, parentId?: string): Promise<string>;
  removeFolder(id: string): Promise<void>;
  setFolderIcon?(id: string, icon?: string): Promise<void>;
  move(noteId: string, folderId: string): Promise<string | void>;
  tag(noteId: string, name: string, add: boolean): Promise<void>;
}

export function ancestors(folders: Folder[], id?: string) {
  const path: Folder[] = [];
  while (id) {
    const folder = folders.find((f) => f.id === id);
    if (!folder || path.includes(folder)) break;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}

export function folderPath(folders: Folder[], id?: string) {
  return ancestors(folders, id)
    .map((f) => f.name)
    .join(" / ");
}

export function flattenFolderTree(folders: Folder[]): { folder: Folder; depth: number }[] {
  const byParent = new Map<string, Folder[]>();
  const known = new Set(folders.map((f) => f.id));
  for (const folder of folders) {
    const parent = folder.parentId && known.has(folder.parentId) ? folder.parentId : "";
    const list = byParent.get(parent);
    if (list) list.push(folder);
    else byParent.set(parent, [folder]);
  }
  const out: { folder: Folder; depth: number }[] = [];
  const visited = new Set<string>();
  const visit = (parent: string, depth: number) => {
    const children = (byParent.get(parent) ?? []).sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of children) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      out.push({ folder, depth });
      visit(folder.id, depth + 1);
    }
  };
  visit("", 0);
  return out;
}
