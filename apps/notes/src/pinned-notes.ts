const KEY_PREFIX = "raasta-notes:pinned:";

export function pinnedStorageKey(workspaceId: string): string {
  return `${KEY_PREFIX}${encodeURIComponent(workspaceId)}`;
}

export function readPinnedNotes(workspaceId: string): string[] {
  try {
    const raw = window.localStorage.getItem(pinnedStorageKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0))];
  } catch {
    return [];
  }
}

export function writePinnedNotes(workspaceId: string, ids: string[]): void {
  try {
    const unique = [...new Set(ids.filter((id) => id.length > 0))];
    if (unique.length) {
      window.localStorage.setItem(pinnedStorageKey(workspaceId), JSON.stringify(unique));
    } else {
      window.localStorage.removeItem(pinnedStorageKey(workspaceId));
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function togglePinnedNote(ids: string[], noteId: string): string[] {
  if (!noteId) return ids;
  return ids.includes(noteId) ? ids.filter((id) => id !== noteId) : [...ids, noteId];
}

export function replacePinnedNoteId(ids: string[], oldId: string, newId: string): string[] {
  if (!oldId || !newId || oldId === newId || !ids.includes(oldId)) return ids;
  return [...new Set(ids.map((id) => (id === oldId ? newId : id)))];
}
