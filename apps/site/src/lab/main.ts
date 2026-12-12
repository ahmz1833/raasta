import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/vazirmatn";

import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/lab.css";

import type { DocumentFormat, EditorController, EditorMode, EditorPresetName } from "@raasta/core";
import type { PreviewHandle } from "@raasta/renderer";
import { initI18n, locale, onLocaleChange, setLocale, t, type MessageKey } from "../i18n";
import { createMockAssets } from "../lib/assets";
import { demoComponents } from "../lib/components";
import { copyText } from "../lib/copy";
import { $, $$, h } from "../lib/dom";
import { loadRenderer, mountEditor } from "../lib/editor";
import { transition } from "../lib/motion";
import { initTheme, onThemeChange, setTheme, theme } from "../lib/theme";
import { getSample, SAMPLES } from "./fixtures";
import {
  decodeLabHash,
  DEFAULT_LAB_STATE,
  encodeLabState,
  type LabChromeState,
  type LabFeatureState,
  type LabState,
} from "./state";

const FEATURE_KEYS: Array<{ key: keyof LabFeatureState; labelKey: MessageKey }> = [
  { key: "inputRules", labelKey: "lab.f.inputRules" },
  { key: "smartPairs", labelKey: "lab.f.smartPairs" },
  { key: "math", labelKey: "lab.f.math" },
  { key: "mermaid", labelKey: "lab.f.mermaid" },
  { key: "gfmTables", labelKey: "lab.f.gfmTables" },
  { key: "callouts", labelKey: "lab.f.callouts" },
  { key: "rawHtml", labelKey: "lab.f.rawHtml" },
  { key: "customJsx", labelKey: "lab.f.customJsx" },
  { key: "zwnjShortcuts", labelKey: "lab.f.zwnjShortcuts" },
  { key: "showInvisibles", labelKey: "lab.f.showInvisibles" },
  { key: "normalizePersianOnPaste", labelKey: "lab.f.normalizePersianOnPaste" },
  { key: "scrollSync", labelKey: "lab.f.scrollSync" },
  { key: "justifyParagraphs", labelKey: "lab.f.justifyParagraphs" },
  { key: "sourceLineNumbers", labelKey: "lab.f.sourceLineNumbers" },
  { key: "sourceActiveLine", labelKey: "lab.f.sourceActiveLine" },
  { key: "sourceWordWrap", labelKey: "lab.f.sourceWordWrap" },
  { key: "sourceMonospace", labelKey: "lab.f.sourceMonospace" },
  { key: "readOnly", labelKey: "lab.f.readOnly" },
];

const CHROME_KEYS: Array<{ key: keyof LabChromeState; labelKey: MessageKey }> = [
  { key: "bubbleMenu", labelKey: "lab.c.bubbleMenu" },
  { key: "slashMenu", labelKey: "lab.c.slashMenu" },
  { key: "statusBar", labelKey: "lab.c.statusBar" },
  { key: "blockHandles", labelKey: "lab.c.blockHandles" },
  { key: "outline", labelKey: "lab.c.outline" },
];

initTheme();
initI18n();

// Theme and language toggles
for (const btn of $$<HTMLButtonElement>('[data-action="theme"]')) {
  btn.addEventListener("click", () => {
    const next = theme() === "dark" ? "light" : "dark";
    void transition("theme", () => setTheme(next));
  });
}
for (const btn of $$<HTMLButtonElement>('[data-action="lang"]')) {
  btn.addEventListener("click", () => {
    const next = locale() === "fa" ? "en" : "fa";
    void transition("locale", () => setLocale(next), { direction: next === "fa" ? "forward" : "back" });
  });
}

async function bootLab(): Promise<void> {
  const sampleSelect = $<HTMLSelectElement>("#lab-sample")!;
  const presetSelect = $<HTMLSelectElement>("#lab-preset")!;
  const modeGroup = $("#lab-mode")!;
  const formatGroup = $("#lab-format")!;
  const toggleOutputBtn = $<HTMLButtonElement>("#toggle-output")!;
  const togglePreviewBtn = $<HTMLButtonElement>("#toggle-preview")!;
  const copyBtn = $<HTMLButtonElement>("#lab-copy")!;
  const downloadBtn = $<HTMLButtonElement>("#lab-download")!;
  const shareBtn = $<HTMLButtonElement>("#lab-share")!;
  const settingsBtn = $<HTMLButtonElement>("#lab-settings-btn")!;
  const drawerCloseBtn = $<HTMLButtonElement>("#lab-drawer-close")!;
  const drawer = $("#lab-drawer")!;
  const backdrop = $("#lab-backdrop")!;
  const workspace = $("#lab-workspace")!;
  const editorStage = $("#lab-editor-stage")!;
  const editorHost = $("#lab-editor")!;
  const paneOutput = $("#pane-output")!;
  const panePreview = $("#pane-preview")!;
  const outputCode = $("#lab-output-code")!;
  const outputMeta = $("#output-meta")!;
  const previewHost = $("#lab-preview")!;
  const chkPaneOutput = $<HTMLInputElement>("#chk-pane-output")!;
  const chkPanePreview = $<HTMLInputElement>("#chk-pane-preview")!;
  const drawerFeatures = $("#drawer-features")!;
  const drawerChrome = $("#drawer-chrome")!;
  const drawerWidth = $("#drawer-width")!;
  const resetBtn = $<HTMLButtonElement>("#lab-reset")!;
  const statusChars = $("#status-chars")!;
  const statusDirty = $("#status-dirty")!;
  const statusDiag = $("#status-diag")!;
  const statusWidth = $("#status-width")!;

  function initialState(): LabState {
    const defaults = structuredClone(DEFAULT_LAB_STATE);
    defaults.features.normalizePersianOnPaste = locale() === "fa";
    return defaults;
  }

  const state = initialState();
  const restored = await decodeLabHash(location.hash);
  if (restored) {
    Object.assign(state, restored, {
      features: { ...state.features, ...(restored.features ?? {}) },
      chrome: { ...DEFAULT_LAB_STATE.chrome, ...(restored.chrome ?? {}) },
    });
  }

  let editor: EditorController | null = null;
  let preview: PreviewHandle | null = null;
  let diagnosticCount = 0;

  // Populate samples dropdown
  const renderSamples = () => {
    const cur = state.sample;
    sampleSelect.replaceChildren(
      ...SAMPLES.map((s) =>
        h("option", {
          value: s.id,
          text: s.id === "welcome" ? t("lab.sampleWelcome") : `${s.title} (.${s.format})`,
        }),
      ),
    );
    sampleSelect.value = cur;
  };
  renderSamples();

  // Populate drawer checkboxes
  const featureInputs = new Map<keyof LabFeatureState, HTMLInputElement>();
  const chromeInputs = new Map<keyof LabChromeState, HTMLInputElement>();

  const renderDrawerToggles = () => {
    drawerFeatures.replaceChildren(
      ...FEATURE_KEYS.map(({ key, labelKey }) => {
        const input = h("input", { type: "checkbox", "data-feature": key });
        input.checked = state.features[key];
        input.addEventListener("change", () => {
          state.features[key] = input.checked;
          applyOptionsToEditor();
        });
        featureInputs.set(key, input);
        return h("label", { class: "drawer-check" }, input, h("span", { text: t(labelKey) }));
      }),
    );

    drawerChrome.replaceChildren(
      ...CHROME_KEYS.map(({ key, labelKey }) => {
        const input = h("input", { type: "checkbox" });
        input.checked = state.chrome[key];
        input.addEventListener("change", () => {
          state.chrome[key] = input.checked;
          applyOptionsToEditor();
        });
        chromeInputs.set(key, input);
        return h("label", { class: "drawer-check" }, input, h("span", { text: t(labelKey) }));
      }),
    );
  };
  renderDrawerToggles();

  const updatePanes = () => {
    paneOutput.hidden = !state.showOutput;
    panePreview.hidden = !state.showPreview;
    const openCount = Number(state.showOutput) + Number(state.showPreview);
    workspace.dataset.panes = String(openCount);
    toggleOutputBtn.setAttribute("aria-pressed", String(state.showOutput));
    togglePreviewBtn.setAttribute("aria-pressed", String(state.showPreview));
    chkPaneOutput.checked = state.showOutput;
    chkPanePreview.checked = state.showPreview;
    if (editor) {
      if (state.showOutput) outputCode.textContent = editor.getValue();
      if (state.showPreview && !preview) {
        mountPreview().update(editor.getValue());
      } else if (!state.showPreview && preview) {
        preview.destroy();
        preview = null;
      }
    }
  };

  const updateWidth = () => {
    const w = state.width;
    editorStage.style.setProperty("--lab-w", w === "full" ? "100%" : `${w}px`);
    statusWidth.textContent = w === "full" ? t("lab.widthFull") : `${w}px`;
    for (const btn of $$<HTMLButtonElement>("[data-width]", drawerWidth)) {
      btn.setAttribute("aria-pressed", String(btn.dataset.width === w));
    }
  };

  const updateSegmented = () => {
    presetSelect.value = state.preset;
    for (const btn of $$<HTMLButtonElement>("[data-mode]", modeGroup)) {
      btn.setAttribute("aria-checked", String(btn.dataset.mode === state.mode));
    }
    for (const btn of $$<HTMLButtonElement>("[data-format]", formatGroup)) {
      btn.setAttribute("aria-checked", String(btn.dataset.format === state.format));
    }
    outputMeta.textContent = `.${state.format}`;
  };

  const syncDerivedViews = (val: string) => {
    if (state.showOutput) outputCode.textContent = val;
    statusChars.textContent = `${val.length.toLocaleString(locale() === "fa" ? "fa-IR" : "en-US")} ${t("lab.chars")}`;
    const isDirty = editor?.isDirty() ?? false;
    statusDirty.textContent = t(isDirty ? "lab.dirty" : "lab.clean");
    statusDiag.textContent = `${diagnosticCount} ${t("lab.diagnostics")}`;
    preview?.update(val);
  };

  const applyOptionsToEditor = () => {
    if (!editor) return;
    const { readOnly, ...features } = state.features;
    editor.updateOptions({
      preset: state.preset,
      format: state.format,
      readOnly,
      features: {
        ...features,
        modes: ["wysiwyg", "source", "split"],
      },
      chrome: {
        ...state.chrome,
      },
      layout: { height: "100%", minHeight: "100%" },
    });
    if (editor.getMode() !== state.mode) {
      editor.setMode(state.mode, { force: true });
    }
    preview?.setOptions({
      format: state.format,
      justifyParagraphs: state.features.justifyParagraphs,
      math: state.features.math,
      mermaid: state.features.mermaid,
      rawHtml: state.features.rawHtml,
      theme: theme(),
      locale: locale(),
      components: demoComponents,
      target: "editor",
    });
    syncDerivedViews(editor.getValue());
  };

  // Drawer open/close
  const setDrawer = (open: boolean) => {
    drawer.dataset.open = String(open);
    drawer.setAttribute("aria-hidden", String(!open));
    settingsBtn.setAttribute("aria-expanded", String(open));
    backdrop.hidden = !open;
  };
  settingsBtn.addEventListener("click", () => setDrawer(drawer.dataset.open !== "true"));
  drawerCloseBtn.addEventListener("click", () => setDrawer(false));
  backdrop.addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer.dataset.open === "true") setDrawer(false);
  });

  // Top bar listeners
  sampleSelect.addEventListener("change", async () => {
    const item = getSample(sampleSelect.value);
    if (!item) return;
    state.sample = item.id;
    const content = await item.load();
    if (state.sample !== item.id) return;
    state.format = item.format;
    state.value = content;
    updateSegmented();
    if (editor) {
      if (editor.getOptions().format !== state.format) {
        editor.updateOptions({ format: state.format });
        preview?.setOptions({ format: state.format });
      }
      editor.setValue(content, { emit: false, markClean: true });
      syncDerivedViews(content);
    }
  });

  presetSelect.addEventListener("change", () => {
    state.preset = presetSelect.value as EditorPresetName;
    if (state.preset === "source-only" && state.mode === "wysiwyg") state.mode = "split";
    updateSegmented();
    applyOptionsToEditor();
  });

  for (const btn of $$<HTMLButtonElement>("[data-mode]", modeGroup)) {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode as EditorMode;
      updateSegmented();
      if (editor) editor.setMode(state.mode, { force: true });
    });
  }

  for (const btn of $$<HTMLButtonElement>("[data-format]", formatGroup)) {
    btn.addEventListener("click", () => {
      state.format = btn.dataset.format as DocumentFormat;
      updateSegmented();
      applyOptionsToEditor();
    });
  }

  toggleOutputBtn.addEventListener("click", () => {
    state.showOutput = !state.showOutput;
    updatePanes();
  });
  togglePreviewBtn.addEventListener("click", () => {
    state.showPreview = !state.showPreview;
    updatePanes();
  });
  chkPaneOutput.addEventListener("change", () => {
    state.showOutput = chkPaneOutput.checked;
    updatePanes();
  });
  chkPanePreview.addEventListener("change", () => {
    state.showPreview = chkPanePreview.checked;
    updatePanes();
  });

  for (const btn of $$<HTMLButtonElement>("[data-width]", drawerWidth)) {
    btn.addEventListener("click", () => {
      state.width = btn.dataset.width ?? "full";
      updateWidth();
    });
  }

  // Copy source
  copyBtn.addEventListener("click", async () => {
    const ok = await copyText(editor?.getValue() ?? "");
    copyBtn.dataset.state = ok ? "copied" : "failed";
    const live = $("#live-region");
    if (live) live.textContent = ok ? t("ui.copied") : t("ui.copyFailed");
    window.setTimeout(() => delete copyBtn.dataset.state, 1500);
  });

  // Download .md / .mdx
  downloadBtn.addEventListener("click", () => {
    const val = editor?.getValue() ?? "";
    const blob = new Blob([val], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: `${state.sample || "document"}.${state.format}` });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Share compressed URL hash
  shareBtn.addEventListener("click", async () => {
    state.value = editor?.getValue() ?? state.value;
    const encoded = await encodeLabState(state);
    const url = new URL(location.href);
    url.hash = `s=${encoded}`;
    history.replaceState(history.state, "", url);
    const ok = await copyText(url.href);
    const lbl = shareBtn.querySelector(".lab-share-label");
    shareBtn.dataset.state = ok ? "copied" : "failed";
    if (lbl) lbl.textContent = ok ? t("lab.shared") : t("ui.copyFailed");
    window.setTimeout(() => {
      delete shareBtn.dataset.state;
      if (lbl) lbl.textContent = t("lab.share");
    }, 1800);
  });

  // Reset Lab
  resetBtn.addEventListener("click", async () => {
    Object.assign(state, initialState());
    const initial = await getSample("welcome")!.load();
    state.value = initial;
    history.replaceState(history.state, "", location.pathname + location.search);
    renderSamples();
    renderDrawerToggles();
    updateSegmented();
    updatePanes();
    updateWidth();
    if (editor) {
      applyOptionsToEditor();
      editor.setValue(initial, { emit: false, markClean: true });
      syncDerivedViews(initial);
    }
    setDrawer(false);
  });

  onLocaleChange((next) => {
    preview?.setOptions({ locale: next });
    renderSamples();
    renderDrawerToggles();
    updateWidth();
    if (editor) syncDerivedViews(editor.getValue());
  });

  onThemeChange((next) => {
    preview?.setOptions({ theme: next });
  });

  // Initial sync
  updateSegmented();
  updatePanes();
  updateWidth();

  // Load initial document + renderer preview + Raasta editor
  const initialDoc = state.value ?? (await (getSample(state.sample) ?? SAMPLES[0]!).load());
  const renderer = await loadRenderer();
  function mountPreview() {
    preview = renderer.createPreview(previewHost, {
      format: state.format,
      justifyParagraphs: state.features.justifyParagraphs,
      math: state.features.math,
      mermaid: state.features.mermaid,
      rawHtml: state.features.rawHtml,
      theme: theme(),
      locale: locale(),
      components: demoComponents,
      target: "editor",
    });
    preview.onSourceSelect((line) => {
      if (editor && editor.getMode() !== "wysiwyg") editor.getEngine()?.setCursorLine(line);
    });
    return preview;
  }
  if (state.showPreview) mountPreview();

  const { readOnly, ...features } = state.features;
  editor = await mountEditor(editorHost, {
    preset: state.preset,
    mode: state.mode,
    format: state.format,
    value: initialDoc,
    readOnly,
    assets: createMockAssets({ durationMs: 1200 }),
    features: {
      ...features,
      modes: ["wysiwyg", "source", "split"],
    },
    chrome: {
      ...state.chrome,
    },
    layout: { height: "100%", minHeight: "100%" },
    onChange(val) {
      syncDerivedViews(val);
    },
  });

  if (editor) {
    editor.on("modeChange", ({ mode }) => {
      state.mode = mode;
      updateSegmented();
    });
    diagnosticCount = (editor.getEngine()?.getDiagnostics?.() ?? editor.validate()).length;
    editor.on("diagnostics", ({ diagnostics }) => {
      diagnosticCount = diagnostics.length;
      statusDiag.textContent = `${diagnosticCount} ${t("lab.diagnostics")}`;
    });
    syncDerivedViews(editor.getValue());
  }
}

void bootLab();
