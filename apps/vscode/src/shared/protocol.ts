import type { ChromeConfig, EditorMode, FeatureFlags, LayoutConfig, Locale, MermaidStyle } from "@raasta/editor";

export type NormalizePersianSetting = "auto" | "on" | "off";

/** The layout and editing preferences that VS Code settings hold. */
export interface ViewSettings
  extends
    Pick<LayoutConfig, "zoom" | "lineSpacing" | "fontFamily" | "codeFontFamily" | "lineNumberPosition">,
    Pick<
      FeatureFlags,
      | "justifyParagraphs"
      | "sourceWordWrap"
      | "sourceLineNumbers"
      | "sourceActiveLine"
      | "sourceMonospace"
      | "showInvisibles"
      | "smartPairs"
      | "inputRules"
      | "scrollSync"
      | "spellcheck"
      | "pasteDigits"
    > {
  outlineLayout: NonNullable<ChromeConfig["outlineLayout"]>;
  visualOutline: boolean;
  mermaidStyle: MermaidStyle;
  sourceFontFamily: string;
  normalizePersianOnPaste: NormalizePersianSetting;
}
/** What the user can change in Raasta's own menu. */
export type ViewChange = Partial<Pick<ViewSettings, "zoom" | "lineSpacing" | "lineNumberPosition">>;

/** Webview URLs of the document's folder and its workspace folder, for relative images. */
export interface PageBases {
  documentBase: string;
  workspaceBase: string;
}

export interface InitMessage extends PageBases {
  type: "init";
  text: string;
  version: number;
  format: "md" | "mdx";
  mode: EditorMode;
  locale: Locale;
  view: ViewSettings;
  readOnly: boolean;
}

/** Everything the read-only preview needs. It gets the whole text again after each change. */
export interface PreviewInitMessage extends PageBases {
  showOutline: boolean;
  type: "init";
  text: string;
  format: "md" | "mdx";
  locale: Locale;
  view: ViewSettings;
}

export type DiffLayout = "unified" | "split";
/** How unchanged blocks around changes are shown in the Changes view. */
export interface DiffContextSettings {
  context: number;
  collapseUnchanged: boolean;
}
/** The half of a diff that a page shows when VS Code gives each version a page of its own. */
export type DiffSide = "original" | "modified";

/** Both versions of a document, for the page that shows its changes. */
export interface DiffTexts {
  original: string;
  modified: string;
}

/** What the page shows: a comparison, or why there is none. */
export type DiffContent = ({ type: "texts" } & DiffTexts) | { type: "problem"; text: string };

export interface DiffInitMessage extends PageBases {
  type: "init";
  content: DiffContent;
  /** Kept in the page's state, which VS Code gives back after a restart. */
  source: DiffSource;
  format: "md" | "mdx";
  locale: Locale;
  view: ViewSettings;
  layout: DiffLayout;
  context: DiffContextSettings;
  /** Unset when the page shows both versions. */
  side?: DiffSide | undefined;
}

/** Addresses of the two compared documents. */
export interface DiffSource {
  original: string;
  modified: string;
}

/** Messages of the sync protocol, from the document to one editor. */
export type SyncToClient =
  | { type: "update"; version: number; changes: unknown; own: boolean; reveal: boolean }
  /** The client's push was applied but left the document as it was. */
  | { type: "ack" }
  | { type: "reject" }
  /** `applied` is the client's last push contained in `text`; `discard` drops its unsent edits. */
  | { type: "resync"; version: number; text: string; applied: number; discard: boolean };

/** `--rst-*` variables for code, or none when the theme's file is unknown. */
export interface SyntaxMessage {
  type: "syntax";
  themeId: string;
  colors: Record<string, string>;
}

/** Where the reader is in one half of a diff, for the other half (see `ScrollSync`). */
export interface ScrollMessage {
  type: "scroll";
  position: number;
}

/** Show the heading that a link in another page names. `href` starts with `#`. */
export interface AnchorMessage {
  type: "anchor";
  href: string;
}

type LookMessage = { type: "locale"; locale: Locale } | { type: "view"; view: ViewSettings } | SyntaxMessage;

export type PreviewMessage =
  | PreviewInitMessage
  | { type: "outline"; visible: boolean }
  | LookMessage
  | AnchorMessage
  | { type: "text"; text: string };

export type DiffMessage =
  | DiffInitMessage
  | LookMessage
  | DiffContent
  | ScrollMessage
  | { type: "layout"; layout: DiffLayout }
  | ({ type: "diffContext" } & DiffContextSettings)
  | { type: "foldAll"; action: "expand" | "collapse" };

export type HostMessage =
  | InitMessage
  | SyncToClient
  | LookMessage
  | AnchorMessage
  | { type: "flush"; id: number }
  | { type: "imageSaved"; id: number; url: string }
  | { type: "imageFailed"; id: number; message: string };

export type SyncToHost = { type: "push"; id: number; version: number; changes: unknown } | { type: "resync" };

export type WebviewMessage =
  | SyncToHost
  | { type: "ready" }
  | { type: "flushed"; id: number }
  | { type: "theme"; id: string }
  | { type: "view"; change: ViewChange }
  | { type: "history"; command: "undo" | "redo" }
  | { type: "openLink"; href: string }
  | { type: "layout"; layout: DiffLayout }
  | { type: "showSource" }
  | ScrollMessage
  | { type: "saveImage"; id: number; name: string; mime: string; data: Uint8Array };

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isWithin = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** Rebuilds a message from known fields only. The webview renders untrusted documents, so nothing it sends is taken as is. */
export function parseWebviewMessage(raw: unknown): WebviewMessage | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case "ready":
    case "resync":
    case "showSource":
      return { type: m.type };
    case "layout":
      return m.layout === "unified" || m.layout === "split" ? { type: "layout", layout: m.layout } : null;
    case "scroll":
      return isWithin(m.position, 0, Number.MAX_SAFE_INTEGER) ? { type: "scroll", position: m.position } : null;
    case "push":
      return isCount(m.id) && isCount(m.version) && Array.isArray(m.changes)
        ? { type: "push", id: m.id, version: m.version, changes: m.changes }
        : null;
    case "flushed":
      return isCount(m.id) ? { type: "flushed", id: m.id } : null;
    case "theme":
      return isText(m.id, 1024) ? { type: "theme", id: m.id } : null;
    case "view": {
      const { zoom, lineSpacing, lineNumberPosition } = (m.change ?? {}) as Record<string, unknown>;
      const change: ViewChange = {};
      if (isWithin(zoom, 0.5, 2)) change.zoom = zoom;
      if (isWithin(lineSpacing, 0.7, 1.5)) change.lineSpacing = lineSpacing;
      if (lineNumberPosition === "auto" || lineNumberPosition === "left" || lineNumberPosition === "right")
        change.lineNumberPosition = lineNumberPosition;
      return Object.keys(change).length ? { type: "view", change } : null;
    }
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
