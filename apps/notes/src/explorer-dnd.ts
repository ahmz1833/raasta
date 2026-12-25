import { ancestors, type Folder } from "./organization";
import type { Note } from "./db";

export const EXPLORER_DRAG_MIME = "application/x-raasta-explorer-item";
export const ROOT_DROP_ID = "__root__";

export type DragItem = { kind: "note"; id: string } | { kind: "folder"; id: string };

export function serializeDragItem(item: DragItem): string {
  return JSON.stringify(item);
}

export function parseDragItem(raw: string): DragItem | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "kind" in parsed &&
      "id" in parsed &&
      (parsed.kind === "note" || parsed.kind === "folder") &&
      typeof parsed.id === "string" &&
      parsed.id.length > 0
    ) {
      return { kind: parsed.kind, id: parsed.id };
    }
  } catch {
    return null;
  }
  return null;
}

export function hasInternalDragType(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  return Array.from(dataTransfer.types).includes(EXPLORER_DRAG_MIME);
}

export function readDragItem(dataTransfer: DataTransfer | null, fallback: DragItem | null): DragItem | null {
  if (dataTransfer) {
    const parsed = parseDragItem(dataTransfer.getData(EXPLORER_DRAG_MIME));
    if (parsed) return parsed;
  }
  return fallback;
}

export function canDropExplorerItem(
  item: DragItem | null,
  targetFolderId: string,
  folders: Folder[],
  notes: Note[],
): boolean {
  if (!item) return false;
  if (targetFolderId && !folders.some((f) => f.id === targetFolderId)) return false;

  if (item.kind === "note") {
    const note = notes.find((n) => n.id === item.id);
    if (!note) return false;
    return (note.folderId ?? "") !== targetFolderId;
  }

  const folder = folders.find((f) => f.id === item.id);
  if (!folder) return false;
  if (folder.id === targetFolderId) return false;
  if ((folder.parentId ?? "") === targetFolderId) return false;
  if (targetFolderId && ancestors(folders, targetFolderId).some((a) => a.id === folder.id)) {
    return false;
  }
  return true;
}

export function getValidFolderTargets(
  item: DragItem,
  folders: Folder[],
  notes: Note[],
): { includeRoot: boolean; folders: Folder[] } {
  return {
    includeRoot: canDropExplorerItem(item, "", folders, notes),
    folders: folders.filter((f) => canDropExplorerItem(item, f.id, folders, notes)),
  };
}
