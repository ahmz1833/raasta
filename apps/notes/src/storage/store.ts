import type { Note } from "../db";
import type { Folder, OrganizationStore } from "../organization";

export type Save = (id: string, revision: number, title: string, content: string) => Promise<number | "conflict">;
export interface Snapshot {
  notes: Note[];
  folders: Folder[];
  skippedFiles?: string[];
}
export interface Store extends OrganizationStore {
  name: string;
  kind: "browser" | "directory" | "file";
  subscribe: (listener: (snapshot: Snapshot) => void) => () => void;
  refresh(): Promise<Snapshot>;
  get(id: string): Promise<Note | undefined>;
  create(title?: string, content?: string, folder?: string, tags?: string[]): Promise<Note>;
  save: Save;
  remove(target: Note, active?: { title: string; content: string }): Promise<void>;
  rename?(note: Note, name: string): Promise<Note>;
  close?(): void;
}
