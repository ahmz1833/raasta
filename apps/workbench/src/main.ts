import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/700.css";
import "./styles.css";
import { createComponentRegistry, createPipeline, MERMAID_STYLES, pipelineOptionsFrom } from "@raasta/core";
import type {
  ChromeConfig,
  DocumentFormat,
  EditorController,
  EditorMode,
  EditorOptions,
  EditorPresetName,
  FeatureFlags,
  LayoutConfig,
  ToolbarOverflow,
  ToolbarVariant,
} from "@raasta/core";
import { mountExportButton } from "@raasta/export";
import { exportFonts } from "./export-fonts";
import { createMockAssets } from "./assets";
import { sampleComponents } from "./components";
import { fixtureFormat, fixtureList, fixtureSources } from "./fixtures";
import { Inspector } from "./inspector";
import {
  BOOLEAN_CHROME,
  BOOLEAN_FEATURES,
  MODES,
  PRESET_NAMES,
  readState,
  writeState,
  type HeightSetting,
  type WidthSetting,
} from "./state";
import { button, checkField, h, section, selectField } from "./ui";
import { installHooks, type WorkbenchHooks } from "./hooks";

type CreateEditor = (target: HTMLElement, options?: EditorOptions) => EditorController;

const labels = {
  en: { language: "en — English", placeholder: "Write something… (/ for commands)" },
  fa: { language: "fa — فارسی", placeholder: "چیزی بنویسید… («/» برای فرمان‌ها)" },
} as const;

const state = readState();
const mock = createMockAssets();
const appEl = document.getElementById("wb-app")!;

let createEditor: CreateEditor | null = null;
let editor: EditorController | null = null;
let exportButton: ReturnType<typeof mountExportButton> | undefined;
/** Options merged in through `__raasta.setOptions` (tests / advanced repro). */
let extraOptions: Partial<EditorOptions> = {};
const syncers: Array<() => void> = [];
/** Format of the last loaded fixture; custom text keeps whatever was active. */
let loadedFormat: DocumentFormat = fixtureFormat(state.fixture) ?? "mdx";
const currentFormat = (): DocumentFormat => state.format ?? loadedFormat;

const inspector = new Inspector(sampleComponents, state.tab, (tab) => {
  state.tab = tab;
  writeState(state);
});

/* ------------------------------------------------------------------ */
/* Layout                                                               */
/* ------------------------------------------------------------------ */

const editorHost = h("div", { class: "wb-editor-host", "data-wb": "editor-host" });
const frame = h("div", { class: "wb-frame", "data-wb": "frame" }, editorHost);
const handle = h("div", { class: "wb-frame-handle", "data-wb": "frame-handle", title: "Drag to resize", role: "separator", "aria-orientation": "vertical" });
frame.append(handle);
const widthReadout = h("output", { class: "wb-readout", "data-wb": "width-readout" });
const errorBox = h("div", { class: "wb-error", "data-wb": "error", hidden: true });
const noticeBox = h("div", { class: "wb-notice", "data-wb": "notice", hidden: true });
const stageScroll = h("div", { class: "wb-stage-scroll" }, errorBox, frame);
const stageBar = h("div", { class: "wb-stage-bar" });
const stage = h("section", { class: "wb-stage" }, stageBar, noticeBox, stageScroll);
const sidebar = h("aside", { class: "wb-sidebar", "data-wb": "sidebar" });
const header = h(
  "header",
  { class: "wb-header" },
  h("h1", { class: "wb-title" }, "Raasta ", h("span", { class: "wb-title-sub", text: "workbench" })),
  h(
    "nav",
    { class: "wb-nav" },
    h("a", { href: "./index.html", "aria-current": "page", text: "Vanilla" }),
    h("a", { href: "./react.html", text: "React" }),
    h("a", { href: "./element.html", text: "Web Component" }),
    h("a", { href: "./webview.html", text: "VS Code webview" }),
  ),
  h("span", { class: "wb-spacer" }),
  button("Copy repro link", () => void navigator.clipboard?.writeText(location.href), { id: "copy-link" }),
  button("Inspector", () => toggleInspector(), { id: "toggle-inspector" }),
);
const main = h("div", { class: "wb-main" }, sidebar, stage, inspector.root);
appEl.append(header, main);

function applyAppClasses(): void {
  appEl.dataset.minimal = String(state.minimal);
  appEl.dataset.inspector = String(state.inspector);
  appEl.dataset.wbTheme = state.theme;
  frame.classList.toggle("wb-palette-custom", state.palette === "custom");
  frame.classList.toggle("wb-font-vazirmatn", state.font === "vazirmatn");
  frame.classList.toggle("wb-font-system", state.font === "system");
  frame.dataset.height = state.height;
}

function toggleInspector(): void {
  state.inspector = !state.inspector;
  applyAppClasses();
  writeState(state);
  inspector.schedule();
}

/* ------------------------------------------------------------------ */
/* Width / height                                                       */
/* ------------------------------------------------------------------ */

function setWidth(w: WidthSetting): void {
  state.width = w;
  frame.style.width = w === "100%" ? "100%" : `${w}px`;
  for (const b of stageBar.querySelectorAll<HTMLButtonElement>("[data-wb-width]")) {
    b.setAttribute("aria-pressed", String(b.dataset.wbWidth === String(w)));
  }
  writeState(state);
}

new ResizeObserver(() => {
  widthReadout.textContent = `${Math.round(frame.getBoundingClientRect().width)}px`;
}).observe(frame);

handle.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
  const startX = e.clientX;
  const startW = frame.getBoundingClientRect().width;
  const move = (ev: PointerEvent) => setWidth(Math.max(240, Math.round(startW + ev.clientX - startX)));
  const up = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
});

function heightLayout(): Partial<LayoutConfig> {
  if (state.height === "400px") return { height: "400px" };
  if (state.height === "fill") return { height: "100%" };
  return {};
}

function setHeight(hgt: HeightSetting): void {
  state.height = hgt;
  applyAppClasses();
  writeState(state);
  updateOptions({ layout: { ...state.layout, height: heightLayout().height ?? "auto" } });
}

function buildStageBar(): void {
  const widths: WidthSetting[] = [360, 540, 768, 1200, "100%"];
  const group = h("div", { class: "wb-segmented", role: "group", "aria-label": "Container width" });
  for (const w of widths) {
    const b = button(w === "100%" ? "100%" : String(w), () => setWidth(w), { cls: "wb-btn--small" });
    b.dataset.wbWidth = String(w);
    group.append(b);
  }
  const heights = h("div", { class: "wb-segmented", role: "group", "aria-label": "Height" });
  for (const hv of ["auto", "400px", "fill"] as HeightSetting[]) {
    const b = button(hv, () => {
      setHeight(hv);
      heights.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }, { cls: "wb-btn--small" });
    b.setAttribute("aria-pressed", String(state.height === hv));
    b.dataset.wbHeight = hv;
    heights.append(b);
  }
  stageBar.append(h("span", { class: "wb-label", text: "Width" }), group, widthReadout, h("span", { class: "wb-label", text: "Height" }), heights);
}

/* ------------------------------------------------------------------ */
/* Editor lifecycle                                                     */
/* ------------------------------------------------------------------ */

function mergeOptions(base: EditorOptions, extra: Partial<EditorOptions>): EditorOptions {
  return {
    ...base,
    ...extra,
    features: { ...base.features, ...extra.features },
    chrome: { ...base.chrome, ...extra.chrome },
    layout: { ...base.layout, ...extra.layout },
  };
}

function buildOptions(value: string): EditorOptions {
  const base: EditorOptions = {
    preset: state.preset,
    format: currentFormat(),
    value,
    mode: state.mode,
    locale: state.locale,
    theme: state.theme,
    mermaidStyle: state.mermaidStyle,
    dir: state.dir,
    readOnly: state.readOnly,
    features: { ...state.features },
    chrome: { ...state.chrome },
    layout: { ...state.layout, ...heightLayout() },
    components: sampleComponents,
    assets: mock.adapter,
    placeholder: labels[state.locale].placeholder,
  };
  return mergeOptions(base, extraOptions);
}

function showError(err: unknown): void {
  errorBox.hidden = false;
  errorBox.textContent = `Editor failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`;
  console.error(err);
}

function showNotice(text: string, kind: "info" | "warn" = "info"): void {
  noticeBox.hidden = !text;
  noticeBox.textContent = text;
  noticeBox.dataset.kind = kind;
}

function currentValue(): string {
  try {
    return editor?.getValue() ?? fixtureSources[state.fixture] ?? "";
  } catch {
    return inspector.getBaseline();
  }
}

function mountEditor(value: string): EditorController {
  if (!createEditor) throw new Error("@raasta/editor is not loaded");
  if (editor) {
    exportButton?.destroy();
    inspector.detach();
    try {
      editor.destroy();
    } catch (err) {
      console.warn("destroy() threw", err);
    }
    editor = null;
  }
  editorHost.replaceChildren();
  errorBox.hidden = true;
  const instance = createEditor(editorHost, buildOptions(value));
  editor = instance;
  const action = new URLSearchParams(location.search).get("export") === "download" ? "download" : "preview";
  exportButton = mountExportButton(header, { editor: instance, fonts: exportFonts }, { action });
  exportButton.button.classList.add("wb-btn", "wb-btn--primary");
  inspector.attach(instance);
  inspector.log("ready", { preset: state.preset, mode: instance.getMode() });
  instance.on("modeChange", ({ mode }) => {
    syncControls();
    if (state.mode !== mode) {
      state.mode = mode;
      writeState(state);
    }
  });
  instance.on("modeBlocked", ({ requested, diagnostics }) => {
    showNotice(`Switch to ${requested} blocked: ${diagnostics.length} diagnostic(s). Use the editor's force button or fix the source.`, "warn");
    syncControls();
  });
  syncControls();
  return instance;
}

function recreate(): EditorController {
  return mountEditor(currentValue());
}

function updateOptions(patch: Partial<EditorOptions>): void {
  if (!editor) return;
  try {
    editor.updateOptions(patch);
  } catch (err) {
    console.warn("updateOptions failed; recreating", err);
    recreate();
  }
  syncControls();
}

function loadSource(text: string, fixtureId?: string): void {
  if (fixtureId) {
    state.fixture = fixtureId;
    // Loading a fixture follows its file format (.md vs .mdx) unless the user pins one afterwards.
    state.format = undefined;
    loadedFormat = fixtureFormat(fixtureId) ?? "mdx";
    writeState(state);
  }
  inspector.setBaseline(text);
  showNotice("");
  if (!editor) return;
  // Format decides the parser, so a change means a fresh editor rather than setValue.
  if (editor.getOptions().format !== currentFormat()) {
    mountEditor(text);
    syncFixtureList();
    return;
  }
  try {
    editor.setValue(text, { markClean: true });
  } catch (err) {
    console.warn("setValue failed; recreating", err);
    mountEditor(text);
  }
  syncFixtureList();
}

function setFixture(id: string): void {
  const text = fixtureSources[id];
  if (text === undefined) throw new Error(`Unknown fixture "${id}". Known: ${Object.keys(fixtureSources).join(", ")}`);
  loadSource(text, id);
}

/* ------------------------------------------------------------------ */
/* Sidebar controls                                                     */
/* ------------------------------------------------------------------ */

function syncControls(): void {
  for (const s of syncers) {
    try {
      s();
    } catch (err) {
      console.warn(err);
    }
  }
}

function resolved() {
  try {
    return editor?.getOptions() ?? null;
  } catch {
    return null;
  }
}

function buildPresetSection(): HTMLElement {
  const preset = selectField("Preset", PRESET_NAMES, state.preset, (v: EditorPresetName) => {
    state.preset = v;
    // Preset mode wins unless the user pins one after switching.
    state.mode = undefined;
    writeState(state);
    recreate();
  }, "preset");
  const mode = selectField("Mode", MODES, state.mode ?? "wysiwyg", (v: EditorMode) => {
    if (!editor) return;
    const res = editor.setMode(v);
    if (!res.ok) showNotice(`Mode switch refused (${res.diagnostics.length} diagnostics).`, "warn");
    else showNotice("");
    syncControls();
  }, "mode");
  const force = button("Force", () => {
    if (!editor) return;
    editor.setMode(mode.select.value as EditorMode, { force: true });
    syncControls();
  }, { id: "force-mode", cls: "wb-btn--small", title: "setMode(…, { force: true })" });
  syncers.push(() => {
    preset.select.value = state.preset;
    if (editor) mode.select.value = editor.getMode();
    const modes = resolved()?.features.modes ?? MODES;
    for (const opt of mode.select.options) opt.disabled = !modes.includes(opt.value as EditorMode);
  });
  const format = selectField("Format", [["", "auto (fixture file)"], ["mdx", "mdx"], ["md", "md (plain Markdown)"]] as const, state.format ?? "", (v) => {
    state.format = v || undefined;
    writeState(state);
    recreate();
  }, "format");
  syncers.push(() => {
    format.select.value = state.format ?? "";
    format.root.title = `effective: ${currentFormat()}`;
  });
  const readOnly = checkField("Read-only", state.readOnly, (v) => {
    state.readOnly = v;
    writeState(state);
    updateOptions({ readOnly: v });
  }, "readOnly");
  return section(
    "Preset & mode",
    preset.root,
    format.root,
    h("div", { class: "wb-row" }, mode.root, force),
    readOnly.root,
    h("div", { class: "wb-row" }, button("Recreate editor", () => recreate(), { id: "recreate", cls: "wb-btn--small" }), button("Reset overrides", () => {
      state.features = {};
      state.chrome = {};
      state.layout = {};
      extraOptions = {};
      writeState(state);
      recreate();
    }, { id: "reset-overrides", cls: "wb-btn--small" })),
  );
}

function buildFeatureSection(): HTMLElement {
  const box = h("div", { class: "wb-grid" });
  for (const flag of BOOLEAN_FEATURES) {
    const f = checkField(flag, false, (v) => {
      state.features[flag] = v;
      writeState(state);
      updateOptions({ features: { ...state.features } });
    }, `f.${flag}`);
    f.input.dataset.feature = flag;
    syncers.push(() => {
      const r = resolved();
      if (r) f.input.checked = r.features[flag] as boolean;
      f.mark.hidden = !(flag in state.features);
    });
    box.append(f.root);
  }
  const modes = h("div", { class: "wb-row wb-row--wrap" }, h("span", { class: "wb-label", text: "modes" }));
  for (const m of MODES) {
    const c = checkField(m, false, () => {
      const chosen = MODES.filter((x) => (modes.querySelector(`[data-wb-control="mode-${x}"]`) as HTMLInputElement).checked);
      state.features.modes = chosen.length ? chosen : ["wysiwyg"];
      writeState(state);
      updateOptions({ features: { ...state.features } });
    }, `mode-${m}`);
    syncers.push(() => {
      const r = resolved();
      if (r) c.input.checked = r.features.modes.includes(m);
    });
    modes.append(c.root);
  }
  const digits = selectField("pasteDigits", ["keep", "persian", "latin"] as const, "keep", (v) => {
    state.features.pasteDigits = v as FeatureFlags["pasteDigits"];
    writeState(state);
    updateOptions({ features: { ...state.features } });
  }, "f.pasteDigits");
  syncers.push(() => {
    const r = resolved();
    if (r) digits.select.value = r.features.pasteDigits;
  });
  return section("Features", box, modes, digits.root);
}

function buildChromeSection(): HTMLElement {
  const toolbar = selectField<ToolbarVariant>("Toolbar", ["full", "compact", "floating", "none"], "full", (v) => {
    state.chrome.toolbar = v;
    writeState(state);
    updateOptions({ chrome: { ...state.chrome } });
  }, "c.toolbar");
  const overflow = selectField<ToolbarOverflow>("Toolbar overflow", ["menu", "wrap", "scroll"], "menu", (v) => {
    state.layout.toolbarOverflow = v;
    writeState(state);
    updateOptions({ layout: { ...state.layout, ...heightLayout() } });
  }, "l.toolbarOverflow");
  syncers.push(() => {
    const r = resolved();
    if (!r) return;
    toolbar.select.value = r.chrome.toolbarVariant === "custom" ? "full" : r.chrome.toolbarVariant;
    overflow.select.value = r.layout.toolbarOverflow;
  });
  const box = h("div", { class: "wb-grid" });
  for (const opt of BOOLEAN_CHROME) {
    const c = checkField(opt, false, (v) => {
      (state.chrome as Record<string, unknown>)[opt] = v;
      writeState(state);
      updateOptions({ chrome: { ...state.chrome } as Partial<ChromeConfig> });
    }, `c.${opt}`);
    syncers.push(() => {
      const r = resolved();
      if (r) c.input.checked = !!r.chrome[opt];
      c.mark.hidden = !(opt in state.chrome);
    });
    box.append(c.root);
  }
  return section("Chrome", toolbar.root, overflow.root, box);
}

function buildThemeSection(): HTMLElement {
  const locale = selectField("Locale", [["fa", labels.fa.language], ["en", labels.en.language]] as const, state.locale, (v) => {
    state.locale = v;
    writeState(state);
    updateOptions({ locale: v });
  }, "locale");
  const theme = selectField("Theme", ["light", "dark", "auto"] as const, state.theme, (v) => {
    state.theme = v;
    applyAppClasses();
    writeState(state);
    updateOptions({ theme: v });
  }, "theme");
  const diagrams = selectField("Mermaid style", MERMAID_STYLES, state.mermaidStyle, (v) => {
    state.mermaidStyle = v;
    writeState(state);
    updateOptions({ mermaidStyle: v });
  }, "mermaidStyle");
  const palette = selectField("Palette", [["default", "Default"], ["custom", "Custom (--rst-* overrides)"]] as const, state.palette, (v) => {
    state.palette = v;
    applyAppClasses();
    writeState(state);
  }, "palette");
  const font = selectField("Font", [["vazirmatn", "Vazirmatn"], ["system", "System UI"]] as const, state.font, (v) => {
    state.font = v;
    applyAppClasses();
    writeState(state);
  }, "font");
  const dir = selectField("Content dir", [["", "auto (locale)"], ["rtl", "rtl"], ["ltr", "ltr"]] as const, state.dir ?? "", (v) => {
    state.dir = v || undefined;
    writeState(state);
    updateOptions({ dir: state.dir });
  }, "dir");
  const inv = checkField("Show invisibles", false, (v) => {
    state.features.showInvisibles = v;
    writeState(state);
    updateOptions({ features: { ...state.features } });
  }, "showInvisibles");
  syncers.push(() => {
    const r = resolved();
    if (r) inv.input.checked = r.features.showInvisibles;
  });
  return section("Theme & locale", locale.root, theme.root, diagrams.root, palette.root, font.root, dir.root, inv.root);
}

function buildAssetSection(): HTMLElement {
  const s = mock.settings;
  const latency = h("input", { type: "range", min: 0, max: 5000, step: 100, class: "wb-range", "data-wb-control": "latency" });
  latency.value = String(s.latency);
  const latencyOut = h("output", { class: "wb-readout", text: `${s.latency}ms` });
  latency.addEventListener("input", () => {
    s.latency = Number(latency.value);
    latencyOut.textContent = `${s.latency}ms`;
  });
  const steps = h("input", { type: "number", min: 1, max: 50, class: "wb-input wb-input--narrow", "data-wb-control": "progressSteps" });
  steps.value = String(s.progressSteps);
  steps.addEventListener("change", () => (s.progressSteps = Math.max(1, Number(steps.value) || 1)));
  const maxSize = h("input", { type: "number", min: 0, class: "wb-input wb-input--narrow", "data-wb-control": "maxSize" });
  maxSize.value = String(Math.round(s.maxSize / 1024));
  maxSize.addEventListener("change", () => (s.maxSize = Math.max(0, Number(maxSize.value) || 0) * 1024));
  const fail = checkField("Force upload failure", s.fail, (v) => (s.fail = v), "fail");
  return section(
    "Mock assets",
    h("label", { class: "wb-field" }, h("span", { class: "wb-label", text: "Latency" }), h("div", { class: "wb-row" }, latency, latencyOut)),
    h("label", { class: "wb-field" }, h("span", { class: "wb-label", text: "Progress steps" }), steps),
    h("label", { class: "wb-field" }, h("span", { class: "wb-label", text: "Max size (KB, 0 = ∞)" }), maxSize),
    fail.root,
    h(
      "div",
      { class: "wb-row wb-row--wrap" },
      button("Open picker", async () => {
        const refs = await mock.adapter.openPicker?.({ kind: "image", multiple: true });
        if (refs && editor) editor.insertMarkdown(refs.map((r) => `![${r.alt ?? ""}](${r.url})`).join("\n\n"));
      }, { id: "open-picker", cls: "wb-btn--small" }),
      button("exec(image)", () => editor?.exec("image"), { id: "exec-image", cls: "wb-btn--small" }),
    ),
  );
}

let fixtureListEl: HTMLElement | null = null;

function syncFixtureList(): void {
  fixtureListEl?.querySelectorAll<HTMLButtonElement>("[data-wb-fixture]").forEach((b) => {
    b.setAttribute("aria-current", String(b.dataset.wbFixture === state.fixture));
  });
}

function buildFixtureSection(): HTMLElement {
  const filter = h("input", { type: "search", class: "wb-input", placeholder: "Filter by name or tag…", "data-wb-control": "fixture-filter" });
  const list = h("ul", { class: "wb-fixture-list", "data-wb": "fixture-list" });
  fixtureListEl = list;
  for (const f of fixtureList) {
    const b = h(
      "button",
      { type: "button", class: "wb-fixture", "data-wb-fixture": f.id, title: f.description },
      h("span", { class: "wb-fixture-title", text: f.title }),
      h("span", { class: "wb-tags" }, ...f.tags.map((t) => h("span", { class: "wb-tag", text: t })), f.expectsErrors ? h("span", { class: "wb-tag wb-tag--err", text: "errors" }) : null),
    );
    b.addEventListener("click", () => setFixture(f.id));
    const li = h("li", {}, b);
    li.dataset.search = `${f.id} ${f.title} ${f.tags.join(" ")}`.toLowerCase();
    list.append(li);
  }
  filter.addEventListener("input", () => {
    const q = filter.value.trim().toLowerCase();
    for (const li of list.children as HTMLCollectionOf<HTMLElement>) li.hidden = !!q && !li.dataset.search!.includes(q);
  });
  const custom = h("textarea", { class: "wb-textarea", rows: 5, dir: "auto", placeholder: "Paste custom MDX…", "data-wb-control": "custom-mdx" });
  syncFixtureList();
  return section(
    "Fixtures",
    filter,
    list,
    h("div", { class: "wb-row" }, button("Reset to fixture", () => setFixture(state.fixture), { id: "reset-fixture", cls: "wb-btn--small" }), button("Empty", () => loadSource("", ""), { id: "empty-doc", cls: "wb-btn--small" })),
    custom,
    button("Load custom MDX", () => loadSource(custom.value), { id: "load-custom", cls: "wb-btn--small" }),
  );
}

function buildSidebar(): void {
  sidebar.append(buildFixtureSection(), buildPresetSection(), buildFeatureSection(), buildChromeSection(), buildThemeSection(), buildAssetSection());
}

/* ------------------------------------------------------------------ */
/* Boot                                                                 */
/* ------------------------------------------------------------------ */

let resolveReady!: () => void;
let rejectReady!: (e: unknown) => void;
const ready = new Promise<void>((res, rej) => {
  resolveReady = res;
  rejectReady = rej;
});
// Playwright awaits `ready` explicitly; avoid an unhandled-rejection console error on top of the shown error.
ready.catch(() => {});

const hooks: WorkbenchHooks = {
  get editor() {
    if (!editor) throw new Error("Editor not mounted");
    return editor;
  },
  ready,
  setFixture,
  setOptions(o) {
    // Format lives in workbench state so fixture loading can keep it in sync.
    const { format, ...rest } = o;
    extraOptions = mergeOptions(extraOptions as EditorOptions, rest);
    if (typeof o.preset === "string") state.preset = o.preset;
    if (format) state.format = format;
    if (o.mode) state.mode = o.mode;
    recreate();
  },
  setWidth,
  fixtures: fixtureSources,
  fixtureList,
  assets: mock,
  events: inspector.events,
  inspector,
  getBaseline: () => inspector.getBaseline(),
  recreate,
  state,
  loadSource: (text: string) => loadSource(text),
  parse(source: string) {
    const opts = editor ? pipelineOptionsFrom(editor.getOptions()) : {};
    return createPipeline({ ...opts, registry: createComponentRegistry(sampleComponents) }).parse(source);
  },
};
installHooks(hooks);

applyAppClasses();
buildStageBar();
buildSidebar();
setWidth(state.width);

const initialText = fixtureSources[state.fixture] ?? "";
inspector.setBaseline(initialText);

const loadImpl = new URLSearchParams(location.search).get("impl") === "stub"
  ? import("./stub-editor").then((m) => ({ createEditor: m.createStubEditor }))
  : import("@raasta/editor");

loadImpl
  .then((mod) => {
    createEditor = (mod as { createEditor?: CreateEditor }).createEditor ?? null;
    if (typeof createEditor !== "function") throw new Error("@raasta/editor does not export createEditor yet");
    mountEditor(initialText);
    syncFixtureList();
    requestAnimationFrame(() => resolveReady());
  })
  .catch((err) => {
    showError(err);
    rejectReady(err);
  });
