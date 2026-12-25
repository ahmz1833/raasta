import Dexie, { type EntityTable } from "dexie";
import { browserStore } from "../db";
import { fileStore, type LocalHandle } from "./files";
import type { Store } from "./store";

export interface Bookmark {
  id: string;
  name: string;
  handle?: LocalHandle;
  icon?: string;
}
const HOME_ICON_KEY = "raasta-notes:home-workspace-icon";
export function readHomeWorkspaceIcon(): string | undefined {
  try {
    return window.localStorage.getItem(HOME_ICON_KEY) || undefined;
  } catch {
    return undefined;
  }
}
export async function setWorkspaceIcon(id: string, icon?: string): Promise<void> {
  if (id === home.id) {
    try {
      if (icon) window.localStorage.setItem(HOME_ICON_KEY, icon);
      else window.localStorage.removeItem(HOME_ICON_KEY);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    return;
  }
  const existing = await bookmarks.get(id);
  if (!existing) return;
  const next: Bookmark = { ...existing };
  if (icon) next.icon = icon;
  else delete next.icon;
  await bookmarks.put(next);
}
const registry = new Dexie("raasta-workspaces") as Dexie & { entries: EntityTable<Bookmark, "id"> };
registry.version(1).stores({ entries: "id" });
export const bookmarks = registry.entries;
export const home: Bookmark = { id: "home", name: "Browser" };
const browsers = new Map<string, Store>();

export async function connect(item: Bookmark) {
  if (item.handle) {
    const options = { mode: "readwrite" } as const;
    if (
      (await item.handle.queryPermission(options)) !== "granted" &&
      (await item.handle.requestPermission(options)) !== "granted"
    )
      throw new Error("Folder or file access denied.");
    return fileStore(item.handle);
  }
  if (!browsers.has(item.id))
    browsers.set(item.id, browserStore(item.name, item.id === home.id ? undefined : "raasta-workspace-" + item.id));
  return browsers.get(item.id)!;
}
export async function remember(handle: LocalHandle) {
  for (const item of await bookmarks.toArray()) if (item.handle && (await handle.isSameEntry(item.handle))) return item;
  const item = { id: crypto.randomUUID(), name: handle.name, handle };
  await bookmarks.add(item);
  return item;
}
