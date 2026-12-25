const KEY_PREFIX = "raasta-notes:pinned:";
const listeners = new Map<string, Set<(ids: string[]) => void>>();

function notify(workspaceId: string, ids: string[]): void {
  listeners.get(workspaceId)?.forEach((fn) => fn(ids));
}

export function subscribePinnedNotes(workspaceId: string, listener: (ids: string[]) => void): () => void {
  let set = listeners.get(workspaceId);
  if (!set) {
    set = new Set();
    listeners.set(workspaceId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set?.size === 0) listeners.delete(workspaceId);
  };
}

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
  const unique = [...new Set(ids.filter((id) => id.length > 0))];
  try {
    if (unique.length) {
      window.localStorage.setItem(pinnedStorageKey(workspaceId), JSON.stringify(unique));
    } else {
      window.localStorage.removeItem(pinnedStorageKey(workspaceId));
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  notify(workspaceId, unique);
}

export function togglePinnedNote(ids: string[], noteId: string): string[] {
  if (!noteId) return ids;
  return ids.includes(noteId) ? ids.filter((id) => id !== noteId) : [...ids, noteId];
}

export function replacePinnedNoteId(ids: string[], oldId: string, newId: string): string[] {
  if (!oldId || !newId || oldId === newId || !ids.includes(oldId)) return ids;
  return [...new Set(ids.map((id) => (id === oldId ? newId : id)))];
}

export function remapPinnedNoteId(workspaceId: string, oldId: string, newId: string): string[] {
  const current = readPinnedNotes(workspaceId);
  const next = replacePinnedNoteId(current, oldId, newId);
  if (next !== current) writePinnedNotes(workspaceId, next);
  return next;
}
