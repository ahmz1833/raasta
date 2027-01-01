import {
  countWords,
  createComponentRegistry,
  createPipeline,
  createTranslator,
  isSafeUrl,
  pipelineOptionsFrom,
  resolveOptions,
  type AssetKind,
  type AssetRef,
  type CommandArg,
  type CommandId,
  type ComponentRegistry,
  type Diagnostic,
  type EditorController,
  type EditorEngine,
  type EditorEventMap,
  type EditorEventName,
  type EditorMode,
  type EditorOptions,
  type EngineContext,
  type EngineFactory,
  type FeatureFlags,
  type ModeSwitchResult,
  type ParseResult,
  type RaastaPipeline,
  type ResolvedEditorOptions,
  type SelectionInfo,
  type ThemeName,
} from "@raasta/core";
import { bindPreviewLinks, findHeading, type RenderOptions } from "@raasta/renderer";
import * as sourcePkg from "@raasta/source";
import * as wysiwygPkg from "@raasta/wysiwyg";
import { componentDialog, defaultProps, helpDialog, imageDialog, Notices, type DialogHandle } from "./dialogs.js";
import { h, icon, matchKey, schedule } from "./dom.js";
import { FIND_KEY, FindBar, NEXT_KEYS, PREVIOUS_KEYS, replaceKey } from "./find-bar.js";
import { ICONS } from "./icons.js";
import { extractHeadings, Outline } from "./outline.js";
import { createPlainEngine } from "./plain-engine.js";
import { SplitView } from "./split.js";
import { StatusBar } from "./statusbar.js";
import { injectStyles } from "./styles.js";
import { Toolbar, type ViewLayout } from "./toolbar.js";

/** @internal Integration / testing hooks. Not part of the public API. */
export interface InternalEditorOptions {
  /** Override engine factories (tests, custom engines). */
  engines?: Partial<Record<"source" | "wysiwyg", EngineFactory>>;
}

export interface EditorInternals {
  toolbar(): Toolbar | null;
  split(): SplitView | null;
  /** Simulate a container resize (ResizeObserver is unavailable in jsdom). */
  setContainerWidth(px: number): void;
  flush(): void;
  /** Run idle work (word count, outline, diagnostics) now. */
  idle(): void;
}

const internals = new WeakMap<EditorController, EditorInternals>();
/** @internal */
export function getInternals(editor: EditorController): EditorInternals {
  return internals.get(editor)!;
}

export function revealHeading(editor: EditorController, target: string | number): void {
  const line = typeof target === "number" ? target : findHeading(extractHeadings(editor.getValue()), target, (h) => h.text)?.line;
  if (!line) return;
  const split = getInternals(editor)?.split();
  if (split?.isCollapsed() && split.getTab() === "preview") {
    split.preview.flush();
    split.preview.scrollToLine(line);
    split.preview.dom.focus();
    return;
  }
  const engine = editor.getEngine();
  engine?.setCursorLine(line);
  engine?.scrollToLine(line);
  engine?.focus();
}

type Listener = (payload: never) => void;

const IDLE_MS = 250;

const FEATURE_TOGGLE_MAP: Partial<Record<CommandId, keyof FeatureFlags>> = {
  toggleInvisibles: "showInvisibles",
  toggleLineNumbers: "sourceLineNumbers",
  toggleActiveLine: "sourceActiveLine",
  toggleWordWrap: "sourceWordWrap",
  toggleMonospace: "sourceMonospace",
};

const SOURCE_VIEW_TOGGLES: Array<[CommandId, keyof FeatureFlags]> = [
  ["toggleLineNumbers", "sourceLineNumbers"],
  ["toggleActiveLine", "sourceActiveLine"],
  ["toggleWordWrap", "sourceWordWrap"],
  ["toggleMonospace", "sourceMonospace"],
];

const VIEW_KEYS = new Set(["zoom", "lineSpacing", "fontFamily", "codeFontFamily"]);

const READONLY_ALLOWED = new Set<CommandId>([
  "toggleInvisibles",
  "toggleLineNumbers",
  "toggleActiveLine",
  "toggleWordWrap",
  "toggleMonospace",
]);

function mergeOptions(base: EditorOptions, next: Partial<EditorOptions>): EditorOptions {
  const out: EditorOptions = { ...base, ...next };
  for (const key of ["features", "chrome", "layout", "extensions", "messages"] as const) {
    if (next[key] && base[key]) (out as Record<string, unknown>)[key] = { ...base[key], ...next[key] };
  }
  return out;
}

function acceptsFile(file: File, accept: string): boolean {
  const rules = accept.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return rules.some((r) =>
    r.startsWith(".") ? name.endsWith(r) : r.endsWith("/*") ? type.startsWith(r.slice(0, -1)) : type === r,
  );
}

function formatBytes(n: number, locale: string): string {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n)} ${units[i]}`;
}

function sameDiagnostics(a: Diagnostic[], b: Diagnostic[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((d, i) => d.from === b[i]!.from && d.code === b[i]!.code && d.message === b[i]!.message);
}

function emptySelection(o: ResolvedEditorOptions): SelectionInfo {
  return { line: 1, dir: o.dir, dirOverride: "auto", empty: true, active: {}, selectedChars: 0, nearZwnj: false };
}

function formatImageMarkdown(ref: { src: string; alt?: string; title?: string }): string {
  const alt = (ref.alt ?? "").replace(/[[\]\\]/g, "\\$&");
  const src = /[\s()<>]/.test(ref.src) ? `<${ref.src.replace(/[<>]/g, encodeURIComponent)}>` : ref.src;
  const title = ref.title ? ` "${ref.title.replace(/["\\]/g, "\\$&")}"` : "";
  return `![${alt}](${src}${title})`;
}

export function createEditor(target: HTMLElement, options: EditorOptions & InternalEditorOptions = {}): EditorController {
  const doc = target.ownerDocument;
  const engineOverrides = options.engines ?? {};
  let input: EditorOptions = { ...options };
  delete (input as InternalEditorOptions).engines;
  let o = resolveOptions(input);
  let t = createTranslator(o.messages);
  let registry: ComponentRegistry = createComponentRegistry(o.components);
  let pipeline = editorPipeline();
  let pipelineSig = JSON.stringify(pipelineOptionsFrom(o));

  let value = o.value;
  let cleanValue = value;
  let lastEmitted = value;
  let engineDirty = false;
  let mode: EditorMode = o.mode;
  let engine: EditorEngine | null = null;
  let engineToken = 0;
  let selection: SelectionInfo | null = null;
  let diagnostics: Diagnostic[] = [];
  let words = 0;
  let chars = 0;
  let fullscreen = false;
  let destroyed = false;
  let containerWidth = 0;
  let splitRatio = o.layout.splitRatio;
  let dialog: DialogHandle | null = null;
  let cancelFlush: (() => void) | null = null;
  let cancelChrome: (() => void) | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let uploadSeq = 0;
  const uploads = new Map<string, AbortController>();
  const listeners = new Map<string, Set<Listener>>();

  /* ---------------------------------------------------------------- DOM */
  const root = h(doc, "div", { class: "rst-editor" });
  const notices = new Notices(doc, (k, p) => t(k, p));
  const body = h(doc, "div", { class: "rst-body" });
  const main = h(doc, "div", { class: "rst-main" });
  const engineHost = h(doc, "div", { class: "rst-engine-host" });
  const overlay = h(doc, "div", { class: "rst-overlay" });
  body.append(main);
  let toolbar: Toolbar | null = null;
  let statusbar: StatusBar | null = null;
  let outline: Outline | null = null;
  let split: SplitView | null = null;
  let findBar: FindBar | null = null;

  function emit<E extends EditorEventName>(event: E, payload: EditorEventMap[E]) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        (fn as (p: EditorEventMap[E]) => void)(payload);
      } catch (error) {
        console.error(`[raasta] "${event}" listener failed`, error);
      }
    }
  }

  const ownFonts = new Set<string>();
  function applyRootAttrs() {
    root.className = ["rst-editor", o.className].filter(Boolean).join(" ");
    root.lang = o.locale;
    root.dir = o.uiDir;
    const d = root.dataset;
    d.mode = mode;
    d.preset = o.presetName;
    d.dir = o.dir;
    d.theme = o.theme;
    d.format = o.format;
    d.readonly = String(o.readOnly);
    d.container ??= "wide";
    d.sized = String(o.layout.height !== "auto" || o.layout.maxHeight !== "none");
    if (fullscreen) d.fullscreen = "true";
    else delete d.fullscreen;
    const s = root.style;
    s.setProperty("--rst-min-height", o.layout.minHeight);
    s.setProperty("--rst-max-height", o.layout.maxHeight);
    s.setProperty("--rst-height", o.layout.height);
    s.setProperty("--rst-content-max-width", o.layout.contentMaxWidth);
    s.setProperty("--rst-zoom", String(o.layout.zoom));
    s.setProperty("--rst-line-spacing", String(o.layout.lineSpacing));
    // Left alone while the option is unused, so that a host can set the variable itself.
    for (const [name, font] of [["--rst-content-font", o.layout.fontFamily], ["--rst-content-font-mono", o.layout.codeFontFamily]] as const) {
      if (font) s.setProperty(name, font);
      else if (ownFonts.has(name)) s.removeProperty(name);
      if (font) ownFonts.add(name);
      else ownFonts.delete(name);
    }
  }

  /** Restyles the document in place. The toolbar stays, so its menu can remain open. */
  function setView(layout: ViewLayout) {
    pull();
    // An editor that grows with its text is scrolled by the host page, which stays as it is.
    const sized = root.dataset.sized === "true";
    const scroller = engine?.kind === "wysiwyg" ? engine.dom : null;
    const ratio = scroller ? scroller.scrollTop / scroller.scrollHeight : 0;
    const top = engine?.kind === "source" && sized ? engine.getTopLine() : 1;
    input = mergeOptions(input, { layout });
    o = resolveOptions({ ...input, value, mode });
    applyRootAttrs();
    if (scroller) {
      if (sized) scroller.scrollTop = ratio * scroller.scrollHeight;
    } else {
      // CodeMirror caches line heights, and measures them again on an update.
      engine?.updateOptions(o);
      if (top > 1) engine?.scrollToLine(top);
    }
    toolbar?.refreshMenu();
  }

  function resolveEffectiveTheme(theme: ThemeName): "light" | "dark" {
    if (theme === "dark") return "dark";
    if (theme === "light") return "light";
    const win = doc.defaultView;
    if (typeof win?.matchMedia === "function" && win.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function editorPipeline(): RaastaPipeline {
    const base = createPipeline({ ...pipelineOptionsFrom(o), registry });
    // Source validation often precedes the first split render. Let it hand off the tree
    // once, without retaining an entire article when an incremental preview skips it.
    let validated: { source: string; tree: WeakRef<NonNullable<ParseResult["tree"]>> } | null = null;
    return {
      ...base,
      validate(source) {
        const { tree, diagnostics } = base.parse(source);
        validated = mode === "split" && tree ? { source, tree: new WeakRef(tree) } : null;
        return diagnostics;
      },
      parseTree(source) {
        const tree = validated?.source === source ? validated.tree.deref() : undefined;
        validated = null;
        return tree ?? base.parseTree(source);
      },
    };
  }

  function renderOptions(): RenderOptions {
    return {
      pipeline,
      components: registry,
      dir: o.dir,
      locale: o.locale,
      contentLanguage: o.contentLanguage,
      justifyParagraphs: o.features.justifyParagraphs,
      math: o.features.math,
      mermaid: o.features.mermaid,
      mermaidStyle: o.mermaidStyle,
      rawHtml: o.features.rawHtml,
      theme: resolveEffectiveTheme(o.theme),
      styleNonce: o.styleNonce,
      resolveUrl: o.assets?.resolvePreviewUrl?.bind(o.assets),
      sourceLines: true,
      target: "editor",
    };
  }

  function buildChrome() {
    toolbar?.destroy();
    statusbar?.destroy();
    const outlineOpen = outline?.el.dataset.open !== "false";
    outline?.destroy();
    toolbar = statusbar = outline = null;
    if (Array.isArray(o.chrome.toolbar) && (o.chrome.toolbar.length || o.chrome.modeSwitcher)) {
      toolbar = new Toolbar({
        doc,
        layer: overlay,
        t: (k, p) => t(k, p),
        options: () => o,
        getMode: () => mode,
        setMode: (m) => void controller.setMode(m),
        setLineNumberPosition: (lineNumberPosition) => {
          controller.updateOptions({ layout: { lineNumberPosition } });
          engine?.focus();
          emit("layoutChange", { layout: { lineNumberPosition } });
        },
        setView: (layout) => {
          setView(layout);
          emit("layoutChange", { layout });
        },
        run: runItem,
        runHeading,
        extensionItem: (id) => o.extensions.toolbarItems?.find((x) => x.id === id),
      });
    }
    if (o.chrome.statusBar) {
      statusbar = new StatusBar({
        doc,
        t: (k, p) => t(k, p),
        options: () => o,
        onDiagnosticsClick: jumpToDiagnostics,
        onToggleDir: () => {
          if (controller.exec("toggleDir")) engine?.focus();
        },
      });
      // No toolbar to host the mode switcher: park it in the status bar.
      if (!toolbar && o.chrome.modeSwitcher) statusbar.endSlot.append(standaloneModeSwitch(o.chrome.modeSwitcher));
    }
    if (o.chrome.outline) {
      outline = new Outline(doc, t, ({ line }) => revealHeading(controller, line), outlineOpen);
      outline.update(extractHeadings(controller.getValue()));
    }
    // Keep notices, body (hosting the live editing surface), and overlay attached so focus and selection survive chrome rebuilds.
    if (toolbar) root.insertBefore(toolbar.el, notices.el);
    if (statusbar) root.insertBefore(statusbar.el, overlay);
    outline?.mount(body, o.chrome.outlineLayout);
    updateChrome();
    toolbar?.layout();
  }

  function standaloneModeSwitch(modes: EditorMode[]): HTMLElement {
    const group = h(doc, "div", { class: "rst-mode-switch", role: "group", "aria-label": t("mode.switch") });
    for (const m of modes) {
      const label = t(`mode.${m}`);
      const b = h(doc, "button", {
        type: "button", class: "rst-mode-btn", "data-mode": m,
        "aria-pressed": String(m === mode), "aria-label": label, title: label,
      }, icon(doc, ICONS[`mode-${m}`]));
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => void controller.setMode(m));
      group.append(b);
    }
    return group;
  }

  function can(id: string): boolean {
    if (id === "mode" || id === "fullscreen" || id === "help") return true;
    const ext = o.extensions.toolbarItems?.find((x) => x.id === id);
    if (ext) return ext.isEnabled?.(controller) ?? true;
    if (!engine) return false;
    if ((id === "image" || id === "component") && !o.readOnly) return true;
    try {
      return engine.can(id as CommandId);
    } catch {
      return false;
    }
  }

  function isActive(id: string): boolean {
    const ext = o.extensions.toolbarItems?.find((x) => x.id === id);
    if (ext) return ext.isActive?.(controller) ?? false;
    const v = selection?.active[id as CommandId];
    if (v === undefined) {
      const featKey = FEATURE_TOGGLE_MAP[id as CommandId];
      if (featKey) return Boolean(o.features[featKey]);
    }
    return !!v;
  }

  function updateChrome() {
    cancelChrome?.();
    cancelChrome = null;
    toolbar?.update({ selection, can, active: isActive, mode, fullscreen, readOnly: o.readOnly });
    findBar?.update();
    statusbar?.update({ words, chars, selection, mode, diagnostics, dirty: value !== cleanValue });
    for (const b of root.querySelectorAll<HTMLElement>(".rst-statusbar .rst-mode-switch button[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  }

  function scheduleChrome() {
    if (!cancelChrome) cancelChrome = schedule(updateChrome);
  }

  /* -------------------------------------------------------------- value */
  function pull() {
    if (engineDirty && engine) {
      engineDirty = false;
      value = engine.getValue();
    }
  }

  function afterValueChange() {
    if (value === lastEmitted) return;
    lastEmitted = value;
    const dirty = value !== cleanValue;
    split?.update(value);
    scheduleIdle();
    emit("change", { value, dirty });
    try {
      input.onChange?.(value, controller);
    } catch (error) {
      console.error("[raasta] onChange failed", error);
    }
    scheduleChrome();
  }

  function flush() {
    cancelFlush?.();
    cancelFlush = null;
    pull();
    afterValueChange();
  }

  function scheduleIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(idle, IDLE_MS);
  }

  function idle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    if (destroyed) return;
    pull();
    words = countWords(value);
    chars = Array.from(value.replace(/\r?\n/g, "")).length;
    outline?.update(extractHeadings(value));
    refreshDiagnostics();
    updateChrome();
  }

  function refreshDiagnostics() {
    let next: Diagnostic[];
    try {
      next = engine?.getDiagnostics ? engine.getDiagnostics() : pipeline.validate(value);
    } catch {
      next = [];
    }
    if (sameDiagnostics(next, diagnostics)) return;
    diagnostics = next;
    emit("diagnostics", { diagnostics });
  }

  /* ------------------------------------------------------------- engine */
  function factoryFor(kind: "source" | "wysiwyg"): EngineFactory {
    const pkgFactory =
      kind === "source"
        ? (sourcePkg as { createSourceEngine?: EngineFactory }).createSourceEngine
        : (wysiwygPkg as { createWysiwygEngine?: EngineFactory }).createWysiwygEngine;
    return engineOverrides[kind] ?? pkgFactory ?? createPlainEngine;
  }

  function makeContext(token: number): EngineContext {
    const live = () => token === engineToken && !destroyed;
    return {
      get options() {
        return o;
      },
      get pipeline() {
        return pipeline;
      },
      get registry() {
        return registry;
      },
      t: (k, p) => t(k, p),
      onChange() {
        if (!live()) return;
        engineDirty = true;
        if (!cancelFlush) cancelFlush = schedule(flush);
      },
      onSelectionChange(info) {
        if (!live()) return;
        selection = info;
        for (const [cmd, featKey] of SOURCE_VIEW_TOGGLES) {
          const val = info.active[cmd];
          if (typeof val === "boolean" && o.features[featKey] !== val) {
            (o.features as unknown as Record<string, unknown>)[featKey] = val;
            input = mergeOptions(input, { features: { [featKey]: val } });
          }
        }
        emit("selectionChange", info);
        scheduleChrome();
      },
      onFocus() {
        if (!live()) return;
        root.dataset.focused = "true";
        emit("focus", undefined);
      },
      onBlur() {
        if (!live()) return;
        delete root.dataset.focused;
        // Blur is a natural commit point for hosts listening to `change`.
        flush();
        emit("blur", undefined);
      },
      requestMode(m) {
        if (!live()) return;
        const req = m as EditorMode | "toggle-source";
        const next: EditorMode = req === "toggle-source" ? (mode === "wysiwyg" ? "source" : "wysiwyg") : req;
        if (o.features.modes.includes(next)) controller.setMode(next);
      },
      uploadFiles,
      pickAssets,
      get editor() {
        return controller;
      },
      openLink,
    };
  }

  function createEngine(kind: "source" | "wysiwyg"): EditorEngine {
    const token = ++engineToken;
    engineDirty = false;
    return factoryFor(kind)(engineHost, value, makeContext(token));
  }

  function destroyEngine() {
    if (!engine) return;
    pull();
    engineToken++;
    const e = engine;
    engine = null;
    split?.attachEngine(null);
    try {
      e.destroy();
    } finally {
      engineHost.replaceChildren();
    }
  }

  interface Position {
    top: number;
    cursor: number;
    focused: boolean;
  }

  function capture(): Position | null {
    if (!engine) return null;
    try {
      const top = split?.isCollapsed() && split.getTab() === "preview" ? Math.floor(split.preview.getTopLine()) : engine.getTopLine();
      return { top, cursor: engine.getSelectionInfo().line, focused: engine.hasFocus() };
    } catch {
      return null;
    }
  }

  let modeTransition: Animation | undefined;
  function mountMode(pos: Position | null, previous?: EditorMode) {
    const finding = !!findBar?.hasFocus();
    const kind = mode === "wysiwyg" ? "wysiwyg" : "source";
    if (!engine || engine.kind !== kind) {
      destroyEngine();
      try {
        engine = createEngine(kind);
      } catch (error) {
        if (kind === "wysiwyg" && o.features.modes.includes("source")) {
          console.error("[raasta] WYSIWYG engine failed; falling back to source", error);
          mode = "source";
          engine = createEngine("source");
        } else throw error;
      }
    }
    if (mode === "split") {
      if (!split) {
        split = new SplitView({
          doc,
          t: (k, p) => t(k, p),
          ratio: splitRatio,
          scrollSync: o.features.scrollSync,
          renderOptions,
          getValue: () => controller.getValue(),
          engine: () => engine,
          onRatio: (r) => (splitRatio = r),
        });
        bindPreviewLinks(split.preview, openLink);
      } else split.update(controller.getValue());
      split.sourcePane.append(engineHost);
      main.replaceChildren(split.el);
      split.attachEngine(engine);
      applyContainer();
    } else {
      split?.destroy();
      split = null;
      main.replaceChildren(engineHost);
    }
    placeFindBar();
    root.dataset.mode = mode;
    modeTransition?.cancel();
    if (previous && previous !== mode && doc.defaultView?.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) {
      modeTransition = main.animate?.([{ opacity: 0.65 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
    }
    selection = null;
    if (pos && engine) {
      try {
        engine.setCursorLine(pos.cursor, { scroll: false });
        // At the first line there is nothing to restore, and scrolling to it would move the host page.
        if (pos.top > 1) engine.scrollToLine(pos.top);
        if (pos.focused) engine.focus();
      } catch {
        /* position restore is best-effort */
      }
    }
    if (findBar?.opened) {
      findBar.search();
      if (finding) findBar.focus();
    }
    try {
      selection = engine?.getSelectionInfo() ?? null;
    } catch {
      selection = null;
    }
    refreshDiagnostics();
    updateChrome();
    toolbar?.invalidate();
  }

  /** Over the text that is searched, which in split mode is the source pane. */
  function placeFindBar() {
    if (!findBar) return;
    // Moving it takes the focus away from its inputs.
    if (findBar.el.nextSibling !== engineHost) engineHost.before(findBar.el);
    findBar.el.style.top = `${toolbar?.el.offsetHeight ?? 0}px`;
  }

  function openFind(replace = false): boolean {
    if (destroyed || !o.features.findReplace || !engine?.find) return false;
    if (split?.isCollapsed()) split.setTab("source");
    findBar ??= new FindBar({
      doc,
      t: (k, p) => t(k, p),
      locale: () => o.locale,
      readOnly: () => o.readOnly,
      host: engineHost,
      find: () => engine?.find,
      onClose: () => engine?.focus(),
    });
    placeFindBar();
    findBar.open(replace);
    return true;
  }

  function onFindKey(e: KeyboardEvent): boolean {
    if (!o.features.findReplace) return false;
    if (matchKey(e, FIND_KEY)) return openFind();
    if (matchKey(e, replaceKey())) return openFind(true);
    if (!findBar?.opened) return false;
    const dir = NEXT_KEYS.some((k) => matchKey(e, k)) ? 1 : PREVIOUS_KEYS.some((k) => matchKey(e, k)) ? -1 : 0;
    if (dir) findBar.move(dir);
    else if (e.key === "Escape") findBar.close();
    else return false;
    return true;
  }

  function blockMode(requested: EditorMode, errors: Diagnostic[]) {
    emit("modeBlocked", { requested, diagnostics: errors });
    notices.show({
      kind: "mode-blocked",
      tone: "error",
      message: t("mode.blocked", { count: errors.length }),
      diagnostics: errors,
      onDiagnostic: (d) => goToLine(d.line),
      actions: [{ id: "force", label: t("mode.blockedForce"), run: () => controller.setMode(requested, { force: true }) }],
    });
  }

  function goToLine(line: number) {
    if (mode === "wysiwyg" && o.features.modes.includes("source")) controller.setMode("source");
    if (split?.isCollapsed()) split.setTab("source");
    if (!engine) return;
    engine.setCursorLine(line);
    engine.scrollToLine(Math.max(1, line - 3));
    engine.focus();
  }

  function jumpToDiagnostics() {
    idle();
    const first = diagnostics.find((d) => d.severity === "error") ?? diagnostics[0];
    if (first) goToLine(first.line);
  }

  /* ------------------------------------------------------------ actions */
  function runItem(id: string, anchor?: HTMLElement) {
    const ext = o.extensions.toolbarItems?.find((x) => x.id === id);
    if (ext) {
      ext.run(controller);
      scheduleChrome();
      return;
    }
    if (id === "fullscreen") return setFullscreen(!fullscreen);
    if (id === "help") return openHelp();
    if (id === "mode") return;
    void anchor;
    if (controller.exec(id as CommandId) && id !== "image" && id !== "component" && id !== "link") engine?.focus();
  }

  function runHeading(level: 0 | 1 | 2 | 3 | 4 | 5 | 6) {
    if (level === 0) controller.exec("paragraph");
    else controller.exec("heading", { level });
    engine?.focus();
  }

  function setFullscreen(on: boolean) {
    fullscreen = on;
    if (on) root.dataset.fullscreen = "true";
    else delete root.dataset.fullscreen;
    updateChrome();
    toolbar?.layout();
    engine?.focus();
  }

  function closeDialog() {
    dialog?.close();
    dialog = null;
  }

  function openHelp() {
    closeDialog();
    dialog = helpDialog(
      overlay,
      (k, p) => t(k, p),
      () => (dialog = null),
      o.features.findReplace ? { find: FIND_KEY, replace: replaceKey() } : undefined,
    );
  }

  function openImageDialog() {
    closeDialog();
    const a = o.assets;
    const pending = new AbortController();
    dialog = imageDialog(
      overlay,
      {
        t: (k, p) => t(k, p),
        canUpload: !!a?.upload,
        canPick: !!a?.openPicker,
        accept: a?.accept ?? "image/*",
        insert: (ref) => {
          if (destroyed || !engine || o.readOnly || !isSafeUrl(ref.src, "image")) return false;
          if (split?.isCollapsed() && split.getTab() === "preview") split.setTab("source");
          engine.focus();
          if (engine.exec("image", { src: ref.src, alt: ref.alt, title: ref.title })) return true;
          if (!engine.can("image")) return false;
          // Fallback for engines whose image command rejects host-resolved custom schemes (e.g. mock://, s3://).
          engine.insertMarkdown(formatImageMarkdown(ref));
          return true;
        },
        upload: (files) => uploadFiles(files, pending.signal),
        pick: () => pickAssets("image"),
      },
      () => {
        pending.abort();
        dialog = null;
      },
    );
  }

  function openComponentDialog() {
    closeDialog();
    dialog = componentDialog(
      overlay,
      registry,
      o.locale,
      (k, p) => t(k, p),
      (spec) => {
        engine?.focus();
        engine?.exec("component", { name: spec.name, props: defaultProps(spec) });
      },
      () => (dialog = null),
    );
  }

  function openLink(href: string) {
    if (!href) return;
    if (href.startsWith("#")) return revealHeading(controller, href);
    if (o.onOpenLink) return o.onOpenLink(href);
    const win = doc.defaultView;
    win?.open(href, "_blank", "noopener,noreferrer");
  }

  /* ------------------------------------------------------------- assets */
  async function uploadFiles(files: File[], signal?: AbortSignal): Promise<AssetRef[]> {
    const a = o.assets;
    if (!a?.upload || o.readOnly) return [];
    const accept = a.accept ?? "image/*";
    const out = await Promise.all(
      files.map(async (file) => {
        if (!acceptsFile(file, accept)) return null;
        if (a.maxSize != null && file.size > a.maxSize) {
          notices.show({ kind: "upload-error", tone: "error", message: t("image.tooLarge", { size: formatBytes(a.maxSize, o.locale) }), timeout: 6000 });
          return null;
        }
        const id = `u${++uploadSeq}`;
        const ac = new AbortController();
        const cancel = () => ac.abort();
        signal?.addEventListener("abort", cancel, { once: true });
        uploads.set(id, ac);
        const kind: AssetKind = file.type.startsWith("image/") ? "image" : "file";
        const note = notices.show({ kind: `upload:${id}`, tone: "info", message: `${file.name} — ${t("image.uploading", { percent: 0 })}` });
        note.dataset.upload = id;
        emit("uploadStart", { id, file });
        try {
          const ref = await a.upload!(file, {
            kind,
            signal: ac.signal,
            onProgress: (fraction) => {
              const f = Math.max(0, Math.min(1, fraction));
              emit("uploadProgress", { id, fraction: f });
              const msg = note.querySelector(".rst-notice-msg");
              if (msg) msg.textContent = `${file.name} — ${t("image.uploading", { percent: new Intl.NumberFormat(o.locale).format(Math.round(f * 100)) })}`;
            },
          });
          emit("uploadEnd", { id, ref });
          return ref;
        } catch (error) {
          emit("uploadEnd", { id, error });
          if (!ac.signal.aborted)
            notices.show({ kind: "upload-error", tone: "error", message: `${t("image.uploadFailed")}: ${file.name}`, timeout: 6000 });
          return null;
        } finally {
          signal?.removeEventListener("abort", cancel);
          uploads.delete(id);
          note.remove();
        }
      }),
    );
    return out.filter((r): r is AssetRef => !!r);
  }

  async function pickAssets(kind: AssetKind): Promise<AssetRef[] | null> {
    const a = o.assets;
    if (!a?.openPicker) return null;
    return a.openPicker({ kind, multiple: false, accept: a.accept });
  }

  /* ---------------------------------------------------------- container */
  function applyContainer() {
    if (containerWidth > 0) root.dataset.container = containerWidth < 480 ? "narrow" : containerWidth < 900 ? "medium" : "wide";
    split?.setCollapsed(containerWidth > 0 && containerWidth < o.layout.splitCollapseWidthPx);
  }

  const ro =
    typeof ResizeObserver === "function"
      ? new ResizeObserver((entries) => {
          const w = entries[0]?.contentRect.width ?? 0;
          if (w && w !== containerWidth) {
            containerWidth = w;
            applyContainer();
          }
        })
      : null;

  const colorSchemeMedia =
    typeof doc.defaultView?.matchMedia === "function"
      ? doc.defaultView.matchMedia("(prefers-color-scheme: dark)")
      : null;
  const onColorSchemeChange = () => {
    if (!destroyed && o.theme === "auto" && split) split.setRenderOptions(renderOptions());
  };
  colorSchemeMedia?.addEventListener?.("change", onColorSchemeChange);

  function onKeyDown(e: KeyboardEvent) {
    if (!e.defaultPrevented && !dialog && onFindKey(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" && fullscreen && !dialog && !overlay.querySelector(".rst-menu")) {
      e.preventDefault();
      setFullscreen(false);
      return;
    }
    if (matchKey(e, "Mod-Shift-/")) {
      e.preventDefault();
      openHelp();
      return;
    }
    // Fallback for engines that do not bind the shared mode keys themselves.
    if (!e.defaultPrevented && matchKey(e, "Mod-/") && o.features.modes.length > 1) {
      e.preventDefault();
      const next = mode === "wysiwyg" ? "source" : "wysiwyg";
      if (o.features.modes.includes(next)) controller.setMode(next);
    }
  }

  /* --------------------------------------------------------- controller */
  const controller: EditorController = {
    get root() {
      return root;
    },
    getValue() {
      pull();
      return value;
    },
    setValue(next, opts = {}) {
      if (destroyed) return;
      pull();
      if (next !== value) {
        value = next;
        if (!opts.emit) lastEmitted = next;
        // `addToHistory: true` lets engines apply a minimal diff, keeping cursor and scroll.
        engine?.setValue(next, opts.revealChange ? { addToHistory: true, revealChange: true } : { addToHistory: true });
        engineDirty = false;
        split?.update(next);
      }
      if (opts.markClean) cleanValue = next;
      if (opts.emit) afterValueChange();
      scheduleIdle();
      scheduleChrome();
    },
    getMode: () => mode,
    setMode(next, opts = {}) {
      const fail = (diags: Diagnostic[] = []): ModeSwitchResult => ({ ok: false, mode, diagnostics: diags });
      if (destroyed || !o.features.modes.includes(next)) return fail();
      if (next === mode) return { ok: true, mode, diagnostics: [] };
      pull();
      if (next === "wysiwyg" && !opts.force) {
        const errors = pipeline.parse(value).diagnostics.filter((d) => d.severity === "error");
        if (errors.length) {
          blockMode(next, errors);
          return fail(errors);
        }
      }
      const pos = capture();
      const previous = mode;
      mode = next;
      flush();
      mountMode(pos, previous);
      notices.dismiss("mode-blocked");
      emit("modeChange", { mode, previous });
      return { ok: true, mode, diagnostics: [] };
    },
    validate() {
      pull();
      const d = pipeline.validate(value);
      if (!sameDiagnostics(d, diagnostics)) {
        diagnostics = d;
        emit("diagnostics", { diagnostics });
        scheduleChrome();
      }
      return d;
    },
    isDirty() {
      pull();
      return value !== cleanValue;
    },
    markClean() {
      pull();
      cleanValue = value;
      scheduleChrome();
    },
    focus() {
      if (split?.isCollapsed() && split.getTab() === "preview") split.setTab("source");
      engine?.focus();
    },
    exec<C extends CommandId>(command: C, args?: CommandArg<C>): boolean {
      if (!engine || destroyed) return false;
      if (o.readOnly && !READONLY_ALLOWED.has(command)) return false;
      if (command === "image" && !args) {
        openImageDialog();
        return true;
      }
      if (command === "component" && !args) {
        openComponentDialog();
        return true;
      }
      if (split?.isCollapsed() && split.getTab() === "preview") split.setTab("source");
      const ok = engine.exec(command, args);
      if (ok) {
        const featKey = FEATURE_TOGGLE_MAP[command];
        if (featKey) {
          let nextVal: boolean | undefined;
          try {
            const latest = engine.getSelectionInfo();
            selection = latest;
            const activeVal = latest.active[command];
            if (typeof activeVal === "boolean") nextVal = activeVal;
          } catch {
            /* fall back to toggling the flag directly */
          }
          if (nextVal === undefined) nextVal = !o.features[featKey];
          (o.features as unknown as Record<string, unknown>)[featKey] = nextVal;
          input = mergeOptions(input, { features: { [featKey]: nextVal } });
        }
      }
      scheduleChrome();
      return ok;
    },
    can: (command) => can(command),
    insertText(text) {
      engine?.insertText(text);
    },
    insertMarkdown(md) {
      engine?.insertMarkdown(md);
    },
    getSelectionInfo() {
      if (!engine) return selection ?? emptySelection(o);
      return engine.getSelectionInfo();
    },
    getOptions: () => o,
    updateOptions(partial) {
      if (destroyed) return;
      if (partial.layout && Object.keys(partial).length === 1 && Object.keys(partial.layout).every((k) => VIEW_KEYS.has(k))) {
        setView(partial.layout);
        return;
      }
      pull();
      const hadFocus = !!(engine?.hasFocus() || (doc.activeElement && engineHost.contains(doc.activeElement)));
      const pos = capture();
      if (pos && hadFocus) pos.focused = true;
      const { value: nextValue, mode: nextMode, ...rest } = partial;
      input = mergeOptions(input, rest);
      const prevLocale = o.locale;
      o = resolveOptions({ ...input, value, mode });
      t = createTranslator(o.messages);
      registry = createComponentRegistry(o.components);
      const sig = JSON.stringify(pipelineOptionsFrom(o));
      const pipelineChanged = sig !== pipelineSig;
      pipelineSig = sig;
      pipeline = editorPipeline();
      maybeInjectStyles();
      applyRootAttrs();
      notices.clear();
      if (prevLocale !== o.locale) dialog?.close();
      buildChrome();
      if (split) {
        split.scrollSync = o.features.scrollSync;
        split.setRenderOptions(renderOptions());
        applyContainer();
      }
      if (!o.features.modes.includes(mode)) {
        const previous = mode;
        mode = o.features.modes.includes(o.mode) ? o.mode : o.features.modes[0]!;
        mountMode(pos, previous);
        emit("modeChange", { mode, previous });
      } else if (pipelineChanged && engine) {
        destroyEngine();
        mountMode(pos);
      } else {
        engine?.updateOptions(o);
        if (hadFocus && engine && !engine.hasFocus()) engine.focus();
      }
      if (findBar?.opened && !o.features.findReplace) findBar.hide();
      findBar?.sync();
      placeFindBar();
      if (nextMode && nextMode !== mode) controller.setMode(nextMode);
      if (nextValue !== undefined) controller.setValue(nextValue);
      if (hadFocus && engine && !engine.hasFocus()) engine.focus();
      idle();
    },
    openFind: (opts) => openFind(opts?.replace),
    on(event, handler) {
      let set = listeners.get(event);
      if (!set) listeners.set(event, (set = new Set()));
      set.add(handler as Listener);
      return () => set!.delete(handler as Listener);
    },
    getEngine: () => engine,
    destroy() {
      if (destroyed) return;
      flush();
      emit("destroy", undefined);
      destroyed = true;
      modeTransition?.cancel();
      cancelFlush?.();
      cancelChrome?.();
      if (idleTimer) clearTimeout(idleTimer);
      for (const ac of uploads.values()) ac.abort();
      uploads.clear();
      ro?.disconnect();
      colorSchemeMedia?.removeEventListener?.("change", onColorSchemeChange);
      closeDialog();
      root.removeEventListener("keydown", onKeyDown);
      destroyEngine();
      split?.destroy();
      toolbar?.destroy();
      root.remove();
      listeners.clear();
    },
  };

  function maybeInjectStyles() {
    if (!o.injectStyles) return;
    const r: Node = typeof o.injectStyles === "object" ? o.injectStyles.root : target.getRootNode();
    const rootNode = r.nodeType === 9 || r.nodeType === 11 ? (r as Document | ShadowRoot) : doc;
    injectStyles(rootNode, { nonce: o.styleNonce, katexFontsUrl: o.katexFontsUrl });
  }

  internals.set(controller, {
    toolbar: () => toolbar,
    split: () => split,
    setContainerWidth(px) {
      containerWidth = px;
      applyContainer();
      toolbar?.layout();
    },
    flush,
    idle,
  });

  /* -------------------------------------------------------------- init */
  maybeInjectStyles();
  applyRootAttrs();
  root.append(notices.el, body, overlay);
  target.append(root);
  root.addEventListener("keydown", onKeyDown);
  buildChrome();

  let initialBlocked: Diagnostic[] | null = null;
  if (mode === "wysiwyg" && value) {
    const errors = pipeline.parse(value).diagnostics.filter((d) => d.severity === "error");
    // Never open broken MDX in WYSIWYG: start in source so nothing is silently reinterpreted.
    if (errors.length && o.features.modes.includes("source")) {
      mode = "source";
      initialBlocked = errors;
    }
  }
  mountMode(null);
  idle();
  ro?.observe(root);
  containerWidth = root.getBoundingClientRect().width;
  applyContainer();
  if (initialBlocked) blockMode("wysiwyg", initialBlocked);
  queueMicrotask(() => {
    if (!destroyed) emit("ready", undefined);
  });
  return controller;
}
