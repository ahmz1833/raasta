import { createPipeline, normalizeMarkdownSource, type EditorController } from "@raasta/core";
import { ARABIC_PASTE_SAMPLE, BUG_CASES, XRAY_SAMPLES, type BugId } from "../demo/docs";
import { onLocaleChange, richText, t } from "../i18n";
import { pasteText } from "../lib/assets";
import { BidiStage, type Order } from "../lib/bidi-flip";
import { $, $$, h } from "../lib/dom";
import { mountEditor } from "../lib/editor";
import { nextFrame, whenNear } from "../lib/motion";

function moveTabInk(tablist: HTMLElement, tab: HTMLElement): void {
  const ink = $<HTMLElement>(".tab-ink", tablist);
  if (!ink) return;
  const x = tab.offsetLeft;
  const w = tab.offsetWidth;
  ink.style.setProperty("--x", `${x}px`);
  ink.style.setProperty("--w", `${w}px`);
}

function initBugLab(): void {
  const tablist = $("#bug-tabs");
  const panel = $("#bug-panel");
  const titleEl = $("#bug-title");
  const bodyEl = $("#bug-body");
  const actionsEl = $("#bug-actions");
  const pasteBtn = $<HTMLButtonElement>("#bug-paste");
  const copySampleBtn = $<HTMLButtonElement>("#bug-copy-sample");
  const baselineHost = $("#baseline-host");
  const editorHost = $("#bug-editor");
  if (!tablist || !panel || !titleEl || !bodyEl || !baselineHost || !editorHost) return;

  const tabs = $$<HTMLButtonElement>('[role="tab"]', tablist);
  let activeId: BugId = "parens";
  let editor: EditorController | null = null;

  // Create plain browser textarea baseline (`dir="auto"`, no BiDi isolation)
  const baseline = h("textarea", {
    class: "baseline-field",
    dir: "auto",
    lang: "fa",
    spellcheck: "false",
    "aria-label": t("persian.baseline"),
  });
  baselineHost.replaceChildren(baseline);

  if (copySampleBtn) {
    copySampleBtn.dataset.copy = ARABIC_PASTE_SAMPLE;
  }

  const syncCopy = (id: BugId) => {
    const spec = BUG_CASES[id];
    richText(titleEl, t(spec.titleKey));
    richText(bodyEl, t(spec.bodyKey));
    if (actionsEl) actionsEl.hidden = !spec.pasteSample;
    baseline.setAttribute("aria-label", t("persian.baseline"));
  };

  const applyCaseToEditor = (ed: EditorController, id: BugId) => {
    const spec = BUG_CASES[id];
    ed.updateOptions({
      features: { showInvisibles: Boolean(spec.showInvisibles), normalizePersianOnPaste: true },
    });
    if (ed.getMode() !== spec.mode) {
      ed.setMode(spec.mode, { force: true });
    }
    ed.setValue(spec.text, { emit: false, markClean: true });
  };

  const selectBug = (id: BugId, focusTab = false) => {
    activeId = id;
    const spec = BUG_CASES[id];
    for (const tab of tabs) {
      const on = tab.dataset.bug === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) {
        panel.setAttribute("aria-labelledby", tab.id);
        moveTabInk(tablist, tab);
        if (focusTab) tab.focus();
      }
    }
    syncCopy(id);
    baseline.value = spec.text;
    if (editor) applyCaseToEditor(editor, id);
  };

  const pickBug = (id: BugId, focusTab = false) => {
    selectBug(id, focusTab);
    void nextFrame().then(() => tablist.parentElement?.scrollIntoView({ block: "nearest" }));
  };

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const id = tab.dataset.bug as BugId | undefined;
      if (id && BUG_CASES[id]) pickBug(id);
    });
    tab.addEventListener("keydown", (e) => {
      const idx = tabs.indexOf(tab);
      const rtl = document.documentElement.dir === "rtl";
      const nextKey = rtl ? "ArrowLeft" : "ArrowRight";
      const prevKey = rtl ? "ArrowRight" : "ArrowLeft";
      let nextIdx = -1;
      if (e.key === nextKey) nextIdx = (idx + 1) % tabs.length;
      else if (e.key === prevKey) nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        const nextId = tabs[nextIdx]!.dataset.bug as BugId;
        pickBug(nextId, true);
      }
    });
  }

  // "Paste Arabic text into both" demo button
  pasteBtn?.addEventListener("click", () => {
    baseline.value = ARABIC_PASTE_SAMPLE;
    if (!editor) return;
    editor.setValue("", { emit: false, markClean: true });
    editor.focus();
    const surface = editor.root.querySelector<HTMLElement>('.ProseMirror, .cm-content, [contenteditable="true"]');
    const handled = surface ? pasteText(surface, ARABIC_PASTE_SAMPLE) : false;
    if (!handled) {
      // Fallback: insert via controller if synthetic ClipboardEvent was blocked by browser policy
      editor.insertText(normalizeMarkdownSource(ARABIC_PASTE_SAMPLE, createPipeline()));
    }
  });

  // Initial state
  selectBug("parens");
  void nextFrame().then(() => {
    const activeTab = tabs.find((x) => x.dataset.bug === activeId);
    if (activeTab) moveTabInk(tablist, activeTab);
  });

  window.addEventListener(
    "resize",
    () => {
      const activeTab = tabs.find((x) => x.dataset.bug === activeId);
      if (activeTab) moveTabInk(tablist, activeTab);
    },
    { passive: true },
  );

  onLocaleChange(() => {
    syncCopy(activeId);
    void nextFrame().then(() => {
      const activeTab = tabs.find((x) => x.dataset.bug === activeId);
      if (activeTab) moveTabInk(tablist, activeTab);
    });
  });

  // Lazy-mount the comparison Raasta editor when scrolled near
  whenNear(editorHost, () => {
    const spec = BUG_CASES[activeId];
    void mountEditor(editorHost, {
      preset: "compact",
      mode: spec.mode,
      value: spec.text,
      features: {
        modes: ["wysiwyg", "source"],
        showInvisibles: Boolean(spec.showInvisibles),
        normalizePersianOnPaste: true,
      },
      chrome: {
        toolbar: "none",
        statusBar: false,
        modeSwitcher: false,
        bubbleMenu: false,
        slashMenu: false,
      },
      layout: { height: "100%", minHeight: "100%" },
      onReady(ed) {
        editor = ed;
        applyCaseToEditor(ed, activeId);
      },
    });
  });
}

function initXray(): void {
  const input = $<HTMLTextAreaElement>("#xray-input");
  const samplesWrap = $("#xray-samples");
  const orderGroup = $("#xray-order");
  const plainHost = $("#xray-plain");
  const raastaHost = $("#xray-raasta");
  if (!input || !samplesWrap || !orderGroup || !plainHost || !raastaHost) return;

  const plainStage = new BidiStage({ isolate: false });
  const raastaStage = new BidiStage({ isolate: true });
  plainHost.replaceChildren(plainStage.root);
  raastaHost.replaceChildren(raastaStage.root);

  const sampleBtns = $$<HTMLButtonElement>("[data-sample]", samplesWrap);
  const orderBtns = $$<HTMLButtonElement>('[role="radio"]', orderGroup);
  orderGroup.style.setProperty("--n", String(orderBtns.length));

  const setText = (text: string) => {
    plainStage.set(text);
    raastaStage.set(text);
  };

  const selectSample = (index: number) => {
    const sample = XRAY_SAMPLES[index] ?? XRAY_SAMPLES[0]!;
    input.value = sample;
    sampleBtns.forEach((btn, i) => btn.setAttribute("aria-pressed", String(i === index)));
    setText(sample);
  };

  const setOrder = (order: Order, animate = true) => {
    orderBtns.forEach((btn, i) => {
      const on = btn.dataset.order === order;
      btn.setAttribute("aria-checked", String(on));
      if (on) orderGroup.style.setProperty("--i", String(i));
    });
    void Promise.all([plainStage.show(order, animate), raastaStage.show(order, animate)]);
  };

  sampleBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectSample(Number(btn.dataset.sample ?? 0)));
  });

  input.addEventListener("input", () => {
    sampleBtns.forEach((btn) => btn.setAttribute("aria-pressed", "false"));
    setText(input.value);
  });

  orderBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const order = (btn.dataset.order as Order) ?? "screen";
      setOrder(order, true);
    });
  });

  selectSample(0);
  setOrder("screen", false);
}

/** Section 01: Side-by-side Persian Bug Lab + interactive BiDi X-ray visualizer. */
export function initPersian(): void {
  initBugLab();
  initXray();
}
