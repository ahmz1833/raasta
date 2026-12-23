import type { EditorMode, Locale } from "@raasta/editor";

export interface InitMessage {
  type: "init";
  text: string;
  version: number;
  format: "md" | "mdx";
  mode: EditorMode;
  locale: Locale;
  readOnly: boolean;
  /** Webview URLs of the document's folder and its workspace folder, for relative images. */
  documentBase: string;
  workspaceBase: string;
}

/** Messages of the sync protocol, from the document to one editor. */
export type SyncToClient =
  | { type: "update"; version: number; changes: unknown; own: boolean; reveal: boolean }
  /** The client's push was applied but left the document as it was. */
  | { type: "ack" }
  | { type: "reject" }
  /** `applied` is the client's last push contained in `text`; `discard` drops its unsent edits. */
  | { type: "resync"; version: number; text: string; applied: number; discard: boolean };

export type HostMessage =
  | InitMessage
  | SyncToClient
  | { type: "flush"; id: number }
  | { type: "locale"; locale: Locale }
  /** `--rst-*` variables for code, or none when the theme's file is unknown. */
  | { type: "syntax"; themeId: string; colors: Record<string, string> }
  | { type: "imageSaved"; id: number; url: string }
  | { type: "imageFailed"; id: number; message: string };

export type SyncToHost = { type: "push"; id: number; version: number; changes: unknown } | { type: "resync" };

export type WebviewMessage =
  | SyncToHost
  | { type: "ready" }
  | { type: "flushed"; id: number }
  | { type: "theme"; id: string }
  | { type: "history"; command: "undo" | "redo" }
  | { type: "openLink"; href: string }
  | { type: "saveImage"; id: number; name: string; mime: string; data: Uint8Array };

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** Rebuilds a message from known fields only. The webview renders untrusted documents, so nothing it sends is taken as is. */
export function parseWebviewMessage(raw: unknown): WebviewMessage | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case "ready":
    case "resync":
      return { type: m.type };
    case "push":
      return isCount(m.id) && isCount(m.version) && Array.isArray(m.changes)
        ? { type: "push", id: m.id, version: m.version, changes: m.changes }
        : null;
    case "flushed":
      return isCount(m.id) ? { type: "flushed", id: m.id } : null;
    case "theme":
      return isText(m.id, 1024) ? { type: "theme", id: m.id } : null;
    case "history":
      return m.command === "undo" || m.command === "redo" ? { type: "history", command: m.command } : null;
    case "openLink":
      return isText(m.href, 8192) ? { type: "openLink", href: m.href } : null;
    case "saveImage": {
      const data = m.data instanceof ArrayBuffer ? new Uint8Array(m.data) : m.data;
      return isCount(m.id) &&
        isText(m.name, 1024) &&
        isText(m.mime, 128) &&
        data instanceof Uint8Array &&
        data.byteLength <= MAX_IMAGE_BYTES
        ? { type: "saveImage", id: m.id, name: m.name, mime: m.mime, data }
        : null;
    }
    default:
      return null;
  }
}
