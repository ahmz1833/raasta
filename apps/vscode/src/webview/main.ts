import {
  createEditor,
  revealHeading,
  TOOLBAR_FULL,
  type AssetRef,
  type EditorController,
  type EditorEngine,
  type EditorMode,
  type FeatureFlags,
  type Locale,
} from "@raasta/editor";
import type { HostMessage, InitMessage, ViewChange, ViewSettings, WebviewMessage } from "../shared/protocol.js";
import { MAX_IMAGE_BYTES } from "../shared/protocol.js";
import { SyncClient } from "../shared/sync-client.js";
import { toLf } from "../shared/text.js";
import {
  diffViewSettings,
  initialEditorPreferences,
  resolveNormalizePersian,
  sourceFontValue,
} from "../shared/view-settings.js";
import { imageUrl } from "./paths.js";
import { readingPlace, restoreReadingPlace, type ReadingPlace } from "./reading-place.js";
import { applySyntax, requestSyntax, themeKind, watchTheme } from "./theme.js";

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
let currentLocale: Locale = "en";
let lastView: ViewSettings | null = null;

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

function applySourceFont(root: HTMLElement, view: Pick<ViewSettings, "sourceFontFamily" | "codeFontFamily">): void {
  const font = sourceFontValue(view.sourceFontFamily, view.codeFontFamily);
  if (font) {
    root.style.setProperty("--raasta-source-font", font);
    root.dataset.sourceFont = "true";
  } else {
    root.style.removeProperty("--raasta-source-font");
    delete root.dataset.sourceFont;
  }
}

interface SourceVerticalPlace {
  line: number;
  fraction: number;
}

interface SourcePlace {
  vertical: SourceVerticalPlace | null;
  scrollLeft: number;
}

interface SettlingScroll {
  preview: HTMLElement | null;
  place: ReadingPlace | null;
  controller: EditorController;
  engine: EditorEngine | null;
  source: HTMLElement | null;
  sourcePlace: SourcePlace | null;
  sourceAdjustsLeft: number;
  onSourceScroll: (() => void) | null;
  adjustFrame: number;
  repinFrame: number;
  endFrame1: number;
  endFrame2: number;
}

let settling: SettlingScroll | null = null;

function stopSettling(): void {
  if (!settling) return;
  const active = settling;
  settling = null;
  if (active.source && active.onSourceScroll) active.source.removeEventListener("scroll", active.onSourceScroll);
  if (active.adjustFrame) cancelAnimationFrame(active.adjustFrame);
  if (active.repinFrame) cancelAnimationFrame(active.repinFrame);
  if (active.endFrame1) cancelAnimationFrame(active.endFrame1);
  if (active.endFrame2) cancelAnimationFrame(active.endFrame2);
}

function sourceTopLineElement(
  source: HTMLElement,
  curLine: number,
  docText: string,
): { lines: HTMLElement[]; index: number; top: number } | null {
  const top = source.getBoundingClientRect().top;
  const lines = [...source.querySelectorAll<HTMLElement>(".cm-line")];
  if (!lines.length) return null;
  let index = lines.findIndex((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= top && r.bottom > top;
  });
  if (index < 0) {
    index = lines.findIndex((el) => el.getBoundingClientRect().bottom > top);
    if (index < 0) index = lines.length - 1;
  }
  // Subpixel rounding at a line seam can make getTopLine() and bounding rects disagree by 1 line.
  const expected = docText.split(/\r?\n/)[curLine - 1];
  if (expected !== undefined && lines[index]!.textContent !== expected) {
    if (index > 0 && lines[index - 1]!.textContent === expected) index--;
    else if (index + 1 < lines.length && lines[index + 1]!.textContent === expected) index++;
  }
  return { lines, index, top };
}

function captureSourcePlace(source: HTMLElement, engine: EditorEngine, docText: string): SourcePlace | null {
  const { scrollLeft } = source;
  if (source.scrollTop <= 0) return scrollLeft !== 0 ? { vertical: null, scrollLeft } : null;
  const line = engine.getTopLine();
  const hit = sourceTopLineElement(source, line, docText);
  if (!hit) return { vertical: { line, fraction: 0 }, scrollLeft };
  const r = hit.lines[hit.index]!.getBoundingClientRect();
  const fraction = r.height > 0 ? Math.min(Math.max((hit.top - r.top) / r.height, 0), 1) : 0;
  return { vertical: { line, fraction }, scrollLeft };
}

function adjustSourceVertical(
  source: HTMLElement,
  engine: EditorEngine,
  docText: string,
  vertical: SourceVerticalPlace,
): boolean {
  const curLine = engine.getTopLine();
  const hit = sourceTopLineElement(source, curLine, docText);
  if (!hit) return false;
  const target = hit.lines[hit.index + (vertical.line - curLine)];
  if (!target) return false;
  const r = target.getBoundingClientRect();
  const delta = r.top - hit.top + vertical.fraction * r.height;
  if (Math.abs(delta) < 0.5) return false;
  source.scrollTop += delta;
  return true;
}

function adjustSourceHorizontal(source: HTMLElement, scrollLeft: number): boolean {
  if (Math.abs(source.scrollLeft - scrollLeft) < 0.5) return false;
  const before = source.scrollLeft;
  source.scrollLeft = scrollLeft;
  return Math.abs(source.scrollLeft - before) >= 0.5;
}

function adjustSourcePlace(source: HTMLElement, engine: EditorEngine, docText: string, place: SourcePlace): boolean {
  const movedY = place.vertical ? adjustSourceVertical(source, engine, docText, place.vertical) : false;
  const movedX = adjustSourceHorizontal(source, place.scrollLeft);
  return movedY || movedX;
}

function restorePreview(dom: HTMLElement, place: ReadingPlace | null): void {
  if (place) restoreReadingPlace(dom, place);
  else if (dom.scrollTop !== 0) dom.scrollTop = 0;
}

/**
 * Updating options in Raasta resets the split preview DOM and CodeMirror's height map. Keep each
 * pane at its own reading position and block the resulting scroll-sync feedback until layout settles.
 */
function preserveScroll(controller: EditorController, apply: () => void, restoreSource: boolean): void {
  const engine = controller.getEngine();
  const preview = controller.root.querySelector<HTMLElement>(".rst-preview");
  const source = engine?.kind === "source" ? (engine.scrollDOM ?? null) : null;
  const sourcePlace =
    settling && settling.source === source && settling.sourcePlace !== null
      ? settling.sourcePlace
      : source && engine
        ? captureSourcePlace(source, engine, controller.getValue())
        : null;
  const previewPlace =
    settling && settling.preview === preview ? settling.place : preview ? readingPlace(preview) : null;
  stopSettling();

  apply();

  const nextEngine = controller.getEngine();
  const nextPreview = controller.root.querySelector<HTMLElement>(".rst-preview");
  const nextSource = nextEngine?.kind === "source" ? (nextEngine.scrollDOM ?? null) : null;

  if (nextPreview) restorePreview(nextPreview, previewPlace);
  if (restoreSource && nextEngine?.kind === "source" && sourcePlace?.vertical && sourcePlace.vertical.line > 1) {
    nextEngine.scrollToLine(sourcePlace.vertical.line);
  }
  if (!nextPreview && !sourcePlace) return;

  const active: SettlingScroll = {
    preview: nextPreview,
    place: previewPlace,
    controller,
    engine: nextEngine,
    source: nextSource,
    sourcePlace,
    sourceAdjustsLeft: sourcePlace && nextSource && nextEngine ? 4 : 0,
    onSourceScroll: null,
    adjustFrame: 0,
    repinFrame: 0,
    endFrame1: 0,
    endFrame2: 0,
  };
  const armEnd = () => {
    if (active.endFrame1) cancelAnimationFrame(active.endFrame1);
    if (active.endFrame2) cancelAnimationFrame(active.endFrame2);
    active.endFrame1 = requestAnimationFrame(() => {
      active.endFrame1 = 0;
      active.endFrame2 = requestAnimationFrame(() => {
        active.endFrame2 = 0;
        if (settling === active) stopSettling();
      });
    });
  };
  const tryAdjustSource = () => {
    if (settling !== active || active.sourceAdjustsLeft <= 0 || !active.source || !active.engine || !active.sourcePlace)
      return;
    if (adjustSourcePlace(active.source, active.engine, active.controller.getValue(), active.sourcePlace)) {
      active.sourceAdjustsLeft--;
      armEnd();
    }
  };
  if (nextSource) {
    // Registered after SourceEngine's scroll listener, so our rAF runs right after SplitView's
    // fromEngine in the same frame before paint.
    active.onSourceScroll = () => {
      if (settling !== active) return;
      if (active.repinFrame) cancelAnimationFrame(active.repinFrame);
      active.repinFrame = requestAnimationFrame(() => {
        active.repinFrame = 0;
        if (settling !== active) return;
        tryAdjustSource();
        if (active.preview) restorePreview(active.preview, active.place);
      });
      armEnd();
    };
    nextSource.addEventListener("scroll", active.onSourceScroll, { passive: true });
    if (active.sourceAdjustsLeft > 0) {
      // CodeMirror's scrollIntoView applies a 5px yMargin and resets scrollLeft on its measure rAF.
      active.adjustFrame = requestAnimationFrame(() => {
        active.adjustFrame = 0;
        tryAdjustSource();
      });
    }
  }
  settling = active;
  armEnd();
}

function applyView(view: ViewSettings): void {
  if (!editor || !lastView) return;
  const patch = diffViewSettings(lastView, view, viewChange, currentLocale);
  lastView = view;

  const current = editor.getOptions();
  const features: Partial<FeatureFlags> = {};
  for (const [key, value] of Object.entries(patch.features) as Array<[keyof FeatureFlags, unknown]>) {
    if (current.features[key] !== value) (features as Record<string, unknown>)[key] = value;
  }

  const outline = view.visualOutline && editor.getMode() === "wysiwyg";
  const styleChanged = current.mermaidStyle !== view.mermaidStyle;
  const outlineChanged = current.chrome.outline !== outline || current.chrome.outlineLayout !== view.outlineLayout;
  const hasViewLayout = Object.keys(patch.viewLayout).length > 0;
  const hasFeatures = Object.keys(features).length > 0;
  const positionChanged =
    patch.lineNumberPosition !== undefined && current.layout.lineNumberPosition !== patch.lineNumberPosition;
  if (
    !styleChanged &&
    !outlineChanged &&
    !patch.sourceFontChanged &&
    !hasViewLayout &&
    !hasFeatures &&
    !positionChanged
  )
    return;

  preserveScroll(
    editor,
    () => {
      if (patch.sourceFontChanged) applySourceFont(editor!.root, view);
      // Raasta changes these in place (keeping open menus), but only when they come alone.
      if (hasViewLayout || (patch.sourceFontChanged && !hasFeatures && !positionChanged)) {
        editor!.updateOptions({ layout: patch.viewLayout });
      }
      if (styleChanged || hasFeatures || positionChanged || outlineChanged) {
        editor!.updateOptions({
          ...(styleChanged ? { mermaidStyle: view.mermaidStyle } : {}),
          ...(outlineChanged ? { chrome: { outline, outlineLayout: view.outlineLayout } } : {}),
          ...(positionChanged ? { layout: { lineNumberPosition: patch.lineNumberPosition } } : {}),
          ...(hasFeatures ? { features } : {}),
        });
      }
    },
    styleChanged || hasFeatures || positionChanged,
  );
}

/* ----------------------------------------------------------------- startup */

function start(init: InitMessage): void {
  const saved = vscode.getState();
  currentLocale = init.locale;
  lastView = init.view;
  const prefs = initialEditorPreferences(init.view, init.locale);
  const history = (command: "undo" | "redo") => sync!.flush(() => post({ type: "history", command }));
  const mode = saved?.mode ?? init.mode;
  const created = createEditor(document.getElementById("root")!, {
    value: init.text,
    format: init.format,
    mode,
    locale: init.locale,
    readOnly: init.readOnly,
    theme: themeKind(),
    mermaidStyle: init.view.mermaidStyle,
    styleNonce: nonce,
    katexFontsUrl: new URL("./fonts", import.meta.url).href,
    layout: { height: "100vh", minHeight: "0", ...prefs.layout },
    // VS Code has its own Zen Mode, and a webview cannot leave its tab.
    chrome: {
      outlineLayout: init.view.outlineLayout,
      outline: mode === "wysiwyg" && init.view.visualOutline,
      toolbar: TOOLBAR_FULL.filter((item) => item !== "fullscreen"),
    },
    // Valid in the user's own files. Raasta keeps such code as text and never runs it.
    features: { allowEsm: true, allowExpressions: true, tabIndents: true, ...prefs.features },
    history: { undo: () => history("undo"), redo: () => history("redo") },
    onOpenLink: (href) => post({ type: "openLink", href }),
    onChange: () => sync?.capture(),
    assets: {
      upload: (file, { signal }) => saveImage(file, signal),
      resolvePreviewUrl: (url) => imageUrl(url, init.documentBase, init.workspaceBase),
      maxSize: MAX_IMAGE_BYTES,
    },
  });
  editor = created;
  applySourceFont(created.root, init.view);
  created.root.addEventListener(
    "scroll",
    (e) => {
      if (settling && e.target === settling.preview) e.stopPropagation();
    },
    { capture: true },
  );
  for (const type of ["wheel", "pointerdown", "touchstart", "keydown"] as const) {
    created.root.addEventListener(type, stopSettling, { capture: true, passive: true });
  }
  watchTheme(created.root, post, (theme) => preserveScroll(created, () => created.updateOptions({ theme }), true));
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
  created.on("modeChange", () => {
    if (lastView?.visualOutline) applyView(lastView);
    saveState();
  });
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
    case "anchor":
      return editor ? revealHeading(editor, data.href) : undefined;
    case "locale":
      currentLocale = data.locale;
      if (!editor) return;
      return preserveScroll(
        editor,
        () =>
          editor!.updateOptions({
            locale: data.locale,
            ...(lastView?.normalizePersianOnPaste === "auto"
              ? { features: { normalizePersianOnPaste: resolveNormalizePersian("auto", data.locale) } }
              : {}),
          }),
        true,
      );
    case "syntax":
      return applySyntax(data);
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
  // The editor handles these itself, unless the focus is still outside it, as in a tab that was just opened.
  if (mod && !e.altKey && !e.shiftKey && !e.defaultPrevented && !editor?.root.contains(e.target as Node)) {
    if ((e.keyCode === 70 || e.keyCode === 72) && editor?.openFind({ replace: e.keyCode === 72 })) e.preventDefault();
  }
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

requestSyntax(post);
post({ type: "ready" });
