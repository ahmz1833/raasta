import type { EditorController, EditorPresetName } from "@raasta/core";
import { PRESET_DOC } from "../demo/docs";
import { onLocaleChange, t, type MessageKey } from "../i18n";
import { $, $$, h, svg } from "../lib/dom";
import { mountEditor } from "../lib/editor";
import { transition, whenNear } from "../lib/motion";

interface PresetMeta {
  id: EditorPresetName;
  nameKey: MessageKey;
  bodyKey: MessageKey;
  mode: "wysiwyg" | "source" | "split";
}

const PRESET_LIST: PresetMeta[] = [
  { id: "cms", nameKey: "presets.cms.name", bodyKey: "presets.cms.body", mode: "wysiwyg" },
  { id: "obsidian", nameKey: "presets.obsidian.name", bodyKey: "presets.obsidian.body", mode: "wysiwyg" },
  { id: "typora", nameKey: "presets.typora.name", bodyKey: "presets.typora.body", mode: "wysiwyg" },
  { id: "compact", nameKey: "presets.compact.name", bodyKey: "presets.compact.body", mode: "wysiwyg" },
  { id: "source-only", nameKey: "presets.source-only.name", bodyKey: "presets.source-only.body", mode: "split" },
];

/** Minimalist SVG wireframe depicting each preset's chrome and layout. */
function presetThumb(id: EditorPresetName): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 160 100", "aria-hidden": "true" });
  const rect = (x: number, y: number, w: number, hVal: number, fill: string, rx = 3) =>
    svg("rect", { x, y, width: w, height: hVal, rx, fill });

  if (id === "cms") {
    s.append(
      rect(0, 0, 160, 18, "var(--card-2)", 0),
      rect(8, 6, 10, 6, "var(--line-2)", 2),
      rect(22, 6, 10, 6, "var(--line-2)", 2),
      rect(36, 6, 10, 6, "var(--line-2)", 2),
      rect(114, 5, 38, 8, "var(--rtl-soft)", 4),
      rect(24, 30, 112, 8, "var(--ink)", 3),
      rect(36, 44, 100, 5, "var(--line-2)", 2),
      rect(52, 54, 84, 5, "var(--line-2)", 2),
      rect(24, 66, 112, 16, "var(--rtl-soft)", 4),
      rect(0, 88, 160, 12, "var(--card-2)", 0),
    );
  } else if (id === "obsidian") {
    s.append(
      rect(28, 18, 104, 8, "var(--ink)", 3),
      rect(14, 19, 6, 6, "var(--ltr)", 2),
      rect(44, 34, 88, 5, "var(--line-2)", 2),
      rect(58, 44, 74, 5, "var(--line-2)", 2),
      rect(64, 58, 64, 18, "var(--card)", 5),
      svg("rect", { x: 64, y: 58, width: 64, height: 18, rx: 5, fill: "none", stroke: "var(--rtl)", "stroke-width": 1.5 }),
      rect(0, 88, 160, 12, "var(--card-2)", 0),
    );
  } else if (id === "typora") {
    s.append(
      rect(10, 14, 32, 72, "var(--card-2)", 5),
      rect(15, 22, 22, 4, "var(--rtl)", 2),
      rect(15, 31, 16, 3.5, "var(--line-2)", 2),
      rect(15, 39, 19, 3.5, "var(--line-2)", 2),
      rect(54, 18, 92, 9, "var(--ink)", 3),
      rect(64, 34, 82, 5, "var(--line-2)", 2),
      rect(74, 44, 72, 5, "var(--line-2)", 2),
      rect(54, 58, 92, 5, "var(--line-2)", 2),
      rect(80, 68, 66, 5, "var(--line-2)", 2),
    );
  } else if (id === "compact") {
    s.append(
      rect(14, 16, 132, 68, "var(--card)", 8),
      svg("rect", { x: 14, y: 16, width: 132, height: 68, rx: 8, fill: "none", stroke: "var(--line-2)", "stroke-width": 1.2 }),
      rect(14, 16, 132, 16, "var(--card-2)", 6),
      rect(22, 21, 9, 6, "var(--line-2)", 2),
      rect(35, 21, 9, 6, "var(--line-2)", 2),
      rect(48, 21, 9, 6, "var(--line-2)", 2),
      rect(122, 21, 16, 6, "var(--rtl)", 3),
      rect(36, 44, 98, 5, "var(--ink)", 2),
      rect(52, 55, 82, 5, "var(--line-2)", 2),
      rect(70, 66, 64, 5, "var(--line-2)", 2),
    );
  } else {
    // source-only (split view: code + preview)
    s.append(
      rect(0, 0, 160, 16, "var(--card-2)", 0),
      rect(8, 24, 66, 68, "var(--code-bg)", 4),
      rect(14, 32, 34, 4, "var(--ltr)", 2),
      rect(14, 42, 50, 4, "var(--line-2)", 2),
      rect(14, 52, 42, 4, "var(--rtl)", 2),
      rect(14, 62, 46, 4, "var(--line-2)", 2),
      rect(80, 24, 1.5, 68, "var(--line)", 1),
      rect(92, 30, 58, 7, "var(--ink)", 2.5),
      rect(100, 44, 50, 4.5, "var(--line-2)", 2),
      rect(108, 54, 42, 4.5, "var(--line-2)", 2),
      rect(94, 66, 56, 14, "var(--rtl-soft)", 4),
    );
  }
  return s;
}

export function initPresets(): void {
  const cardsHost = $("#preset-cards");
  const stage = $("#preset-stage");
  const editorHost = $("#preset-editor");
  if (!cardsHost || !stage || !editorHost) return;

  let activePreset: EditorPresetName = "cms";
  let editor: EditorController | null = null;

  const selectPreset = (preset: EditorPresetName, focusCard = false) => {
    activePreset = preset;
    const meta = PRESET_LIST.find((p) => p.id === preset) ?? PRESET_LIST[0]!;
    const apply = () => {
      for (const card of $$<HTMLButtonElement>(".preset-card", cardsHost)) {
        const on = card.dataset.preset === preset;
        card.setAttribute("aria-checked", String(on));
        card.tabIndex = on ? 0 : -1;
        if (on && focusCard) card.focus();
      }
      if (editor) {
        const value = editor.getValue();
        editor.updateOptions({
          preset: meta.id,
          mode: meta.mode,
          layout: { height: "100%", minHeight: "100%" },
        });
        if (editor.getMode() !== meta.mode) {
          editor.setMode(meta.mode, { force: true });
        }
        if (editor.getValue() !== value) editor.setValue(value, { emit: false, markClean: true });
      }
    };

    stage.style.viewTransitionName = "preset-morph";
    void transition("preset", apply).finally(() => {
      stage.style.viewTransitionName = "";
    });
  };

  const renderCards = () => {
    cardsHost.replaceChildren(
      ...PRESET_LIST.map((p) => {
        const on = p.id === activePreset;
        const btn = h(
          "button",
          {
            type: "button",
            role: "radio",
            class: "preset-card",
            "data-preset": p.id,
            "aria-checked": String(on),
            tabindex: on ? "0" : "-1",
          },
          h("span", { class: "preset-thumb" }, presetThumb(p.id)),
          h(
            "span",
            { class: "preset-name" },
            h("span", { text: t(p.nameKey) }),
            h("code", { dir: "ltr", text: p.id }),
          ),
          h("span", { class: "preset-body", text: t(p.bodyKey) }),
        );
        btn.addEventListener("click", () => selectPreset(p.id));
        btn.addEventListener("keydown", (e) => {
          const idx = PRESET_LIST.findIndex((x) => x.id === p.id);
          const rtl = document.documentElement.dir === "rtl";
          const nextKey = rtl ? "ArrowLeft" : "ArrowRight";
          const prevKey = rtl ? "ArrowRight" : "ArrowLeft";
          let next = -1;
          if (e.key === nextKey || e.key === "ArrowDown") next = (idx + 1) % PRESET_LIST.length;
          else if (e.key === prevKey || e.key === "ArrowUp") next = (idx - 1 + PRESET_LIST.length) % PRESET_LIST.length;
          else if (e.key === "Home") next = 0;
          else if (e.key === "End") next = PRESET_LIST.length - 1;
          if (next >= 0) {
            e.preventDefault();
            selectPreset(PRESET_LIST[next]!.id, true);
          }
        });
        return btn;
      }),
    );
  };

  renderCards();
  onLocaleChange(renderCards);

  whenNear(editorHost, () => {
    const meta = PRESET_LIST.find((p) => p.id === activePreset) ?? PRESET_LIST[0]!;
    void mountEditor(editorHost, {
      preset: meta.id,
      mode: meta.mode,
      value: PRESET_DOC,
      layout: { height: "100%", minHeight: "100%" },
      onReady(ed) {
        editor = ed;
      },
    });
  });
}
