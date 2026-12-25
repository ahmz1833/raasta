import { ancestors } from "./organization";
import type { Note } from "./db";
import type { Snapshot } from "./storage/store";

// Resolve only against the open workspace. A browser workspace may have duplicate titles.
export function linkedNote(href: string, current: Note, snapshot: Snapshot, browser: boolean) {
  const path = href.split(/[?#]/, 1)[0]!;
  if (!/\.(?:md|markdown)$/i.test(path) || path.startsWith("//")) return;
  const folder = (note: Note) => ancestors(snapshot.folders, note.folderId).map((part) => part.name);
  const parts = path.startsWith("/") ? [] : folder(current);
  for (const raw of path.split("/")) {
    let part: string;
    try {
      part = decodeURIComponent(raw);
    } catch {
      return;
    }
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.pop()) return;
    } else {
      if (/[\\/]/.test(part)) return;
      parts.push(part);
    }
  }
  if (!browser) return snapshot.notes.find((note) => note.id === parts.join("/"));
  const title = parts.pop()?.replace(/\.(?:md|markdown)$/i, "");
  const matches = snapshot.notes.filter((note) => {
    if (note.title !== title) return false;
    const parent = folder(note);
    return parent.length === parts.length && parent.every((name, i) => name === parts[i]);
  });
  return matches.length === 1 ? matches[0] : undefined;
}
