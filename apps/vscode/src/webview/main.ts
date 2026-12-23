import {
  applyTheme,
  createEditor,
  extractHeadings,
  themeFromCssVariables,
  TOOLBAR_FULL,
  VSCODE_THEME,
  type AssetRef,
  type EditorController,
  type EditorMode,
} from "@raasta/editor";
import type { HostMessage, InitMessage, ViewChange, ViewSettings, WebviewMessage } from "../shared/protocol.js";
import { MAX_IMAGE_BYTES } from "../shared/protocol.js";
import { SyncClient } from "../shared/sync-client.js";
import { toLf } from "../shared/text.js";
import { headingSlug, imageUrl } from "./paths.js";

interface ViewState {
  mode: EditorMode;
  topLine: number;
  cursorLine: number;
}

const vscode = acquireVsCodeApi<ViewState>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";

let editor: EditorController | null = null;
let sync: SyncClient | null = null;

/* ------------------------------------------------------------------ images */

const uploads = new Map<number, { resolve(ref: AssetRef): void; reject(error: Error): void }>();
let uploadId = 0;

async function saveImage(file: File, signal: AbortSignal): Promise<AssetRef> {
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const id = ++uploadId;
  return new Promise((resolve, reject) => {
    uploads.set(id, { resolve, reject });
    post({ type: "saveImage", id, name: file.name, mime: file.type, data });
  });
}

/* ------------------------------------------------------------------- theme */

const themeKind = () => {
  const { classList } = document.body;
  return classList.contains("vscode-light") || classList.contains("vscode-high-contrast-light") ? "light" : "dark";
};

const THEME: Record<string, string> = {
  ...VSCODE_THEME,
  // Prose needs to be a little larger than code. This keeps Raasta's 16px at VS Code's default of 14px.
  "font-size": "calc(var(--vscode-editor-font-size, 14px) * 1.143)",
  "ui-font-size": "--vscode-font-size",
  // The bundled Vazirmatn covers Arabic script only, so Latin text gets VS Code's font.
  "font-sans": '"Vazirmatn", var(--vscode-font-family)',
};

let syntax: Record<string, string> = {};

function applySyntax(colors: Record<string, string>): void {
  if (!editor) return void (syntax = colors);
  for (const name of Object.keys(syntax)) if (!(name in colors)) editor.root.style.removeProperty(name);
  syntax = colors;
  applyTheme(editor.root, colors);
}

const themeId = () => document.body.dataset.vscodeThemeId ?? "";
const requestSyntax = () => post({ type: "theme", id: themeId() });

/** Most colors follow through CSS variables. The light/dark choice and the colors of code need help. */
function watchTheme(): void {
  let kind: "light" | "dark" = themeKind();
  let id = themeId();
  new MutationObserver(() => {
    if (themeId() !== id) {
      id = themeId();
      requestSyntax();
    }
    if (themeKind() === kind) return;
    kind = themeKind();
    editor?.updateOptions({ theme: kind });
  }).observe(document.body, { attributes: true, attributeFilter: ["class", "data-vscode-theme-id"] });
}

/* -------------------------------------------------------------------- view */

let viewChange: ViewChange = {};
let savingView: ReturnType<typeof setTimeout> | undefined;

function saveView(): void {
  clearTimeout(savingView);
  if (Object.keys(viewChange).length) post({ type: "view", change: viewChange });
  viewChange = {};
}

/** Wait for the last of several clicks, so that settings.json is written once. */
function viewChanged(change: ViewChange): void {
  viewChange = { ...viewChange, ...change };
  clearTimeout(savingView);
  savingView = setTimeout(saveView, 400);
}

function applyView(view: ViewSettings): void {
  // An unsaved choice is newer than these settings.
  const { lineNumberPosition, ...text } = { ...view, ...viewChange };
  // Raasta changes these in place, but only when they come alone.
  editor!.updateOptions({ layout: text });
  if (editor!.getOptions().layout.lineNumberPosition !== lineNumberPosition)
    editor!.updateOptions({ layout: { lineNumberPosition } });
}

/* ----------------------------------------------------------------- startup */

function openLink(href: string): void {
  if (!href.startsWith("#")) return post({ type: "openLink", href });
  let anchor = href.slice(1);
  try {
    anchor = decodeURIComponent(anchor);
  } catch {
    /* Compare it as written. */
  }
  const heading = extractHeadings(editor!.getValue()).find((h) => headingSlug(h.text) === anchor.toLowerCase());
  if (!heading) return;
  editor!.getEngine()?.setCursorLine(heading.line);
  editor!.getEngine()?.scrollToLine(heading.line);
}

function start(init: InitMessage): void {
  const saved = vscode.getState();
  const history = (command: "undo" | "redo") => sync!.flush(() => post({ type: "history", command }));
  const created = createEditor(document.getElementById("root")!, {
    value: init.text,
    format: init.format,
    mode: saved?.mode ?? init.mode,
    locale: init.locale,
    readOnly: init.readOnly,
    theme: themeKind(),
    styleNonce: nonce,
    katexFontsUrl: new URL("./fonts", import.meta.url).href,
    layout: { height: "100vh", minHeight: "0", ...init.view },
    // VS Code has its own Zen Mode, and a webview cannot leave its tab.
    chrome: { toolbar: TOOLBAR_FULL.filter((item) => item !== "fullscreen") },
    // Valid in the user's own files. Raasta keeps such code as text and never runs it.
    features: { allowEsm: true, allowExpressions: true },
    history: { undo: () => history("undo"), redo: () => history("redo") },
    onOpenLink: openLink,
    onChange: () => sync?.capture(),
    assets: {
      upload: (file, { signal }) => saveImage(file, signal),
      resolvePreviewUrl: (url) => imageUrl(url, init.documentBase, init.workspaceBase),
      maxSize: MAX_IMAGE_BYTES,
    },
  });
  editor = created;
  applyTheme(created.root, themeFromCssVariables(THEME));
  applySyntax(syntax);
  watchTheme();
  sync = new SyncClient(init.text, init.version, {
    read: () => toLf(created.getValue()),
    write: (text, reveal) => created.setValue(text, { markClean: true, revealChange: reveal }),
    post,
  });

  if (saved) {
    created.getEngine()?.setCursorLine(saved.cursorLine);
    created.getEngine()?.scrollToLine(saved.topLine);
  }
  let saving: ReturnType<typeof setTimeout> | undefined;
  const saveState = () => {
    clearTimeout(saving);
    saving = setTimeout(() => {
      const engine = created.getEngine();
      if (engine)
        vscode.setState({
          mode: created.getMode(),
          topLine: engine.getTopLine(),
          cursorLine: engine.getSelectionInfo().line,
        });
    }, 300);
  };
  created.on("selectionChange", saveState);
  created.on("modeChange", saveState);
  created.on("layoutChange", ({ layout: { zoom, lineSpacing, lineNumberPosition } }) =>
    viewChanged(JSON.parse(JSON.stringify({ zoom, lineSpacing, lineNumberPosition })) as ViewChange),
  );
  created.root.addEventListener("scroll", saveState, { capture: true, passive: true });
  if (document.hasFocus()) created.focus();
}

window.addEventListener("message", ({ data }: MessageEvent<HostMessage>) => {
  switch (data.type) {
    case "init":
      return editor ? undefined : start(data);
    case "update":
    case "ack":
    case "reject":
    case "resync":
      return sync?.receive(data);
    case "flush":
      return sync?.flush(() => post({ type: "flushed", id: data.id }));
    case "locale":
      return editor?.updateOptions({ locale: data.locale });
    case "syntax":
      return data.themeId === themeId() ? applySyntax(data.colors) : undefined;
    case "view":
      return editor ? applyView(data.view) : undefined;
    case "imageSaved":
      uploads.get(data.id)?.resolve({ url: data.url });
      uploads.delete(data.id);
      return;
    case "imageFailed":
      uploads.get(data.id)?.reject(new Error(data.message));
      uploads.delete(data.id);
  }
});

/* ------------------------------------------------------------------- input */

window.addEventListener("focus", (e) => {
  if (e.target === window && document.activeElement === document.body) editor?.focus();
});
window.addEventListener("blur", () => {
  sync?.flush();
  saveView();
});
document.addEventListener("visibilitychange", () => sync?.flush());

window.addEventListener("compositionstart", () => sync?.setComposing(true), true);
// The engines read the composed text back shortly after the event.
window.addEventListener("compositionend", () => setTimeout(() => sync?.setComposing(false), 60), true);

// The editor reports changes on animation frames, which stop while a webview is off screen.
let look: ReturnType<typeof setTimeout> | undefined;
window.addEventListener(
  "input",
  () => {
    clearTimeout(look);
    look = setTimeout(() => sync?.capture(), 50);
  },
  true,
);

/**
 * VS Code receives every key that reaches the window, handled or not. Without this, Ctrl+B
 * would make text bold and also toggle the side bar, and Ctrl+Z would undo twice.
 */
document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  // keyCode, because `key` is a Persian letter on a Persian layout.
  if (mod && !e.altKey && (e.keyCode === 90 || e.keyCode === 89)) {
    e.stopPropagation();
    if (e.defaultPrevented || !sync) return;
    // Plain fields, such as those of a dialog, keep the browser's own undo.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    e.preventDefault();
    const command = e.keyCode === 89 || e.shiftKey ? "redo" : "undo";
    sync.flush(() => post({ type: "history", command }));
  } else if (e.defaultPrevented) e.stopPropagation();
  // The shortcut may save or close the file.
  else if (mod && !["Control", "Meta", "Shift", "Alt"].includes(e.key)) sync?.flush();
});

requestSyntax();
post({ type: "ready" });
