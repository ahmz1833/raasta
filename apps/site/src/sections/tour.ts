import type { DocumentFormat, EditorController, EditorMode } from "@raasta/core";
import { TOUR_DOCS, TOUR_FORMAT_MD_DOC, type TourStepId } from "../demo/docs";
import { onLocaleChange, t } from "../i18n";
import { createMockAssets, makeDemoImage, pasteFiles } from "../lib/assets";
import { $, $$, h } from "../lib/dom";
import { mountEditor } from "../lib/editor";
import { transition, whenNear } from "../lib/motion";

const VALID_STEPS: TourStepId[] = ["modes", "input", "tables", "math", "mdx", "security", "assets", "formats"];

export function initTour(): void {
  const stepsWrap = $("#tour-steps");
  const stage = $("#tour-stage");
  const bar = $("#tour-bar");
  const editorHost = $("#tour-editor");
  if (!stepsWrap || !stage || !bar || !editorHost) return;

  const stepBtns = $$<HTMLButtonElement>(".tour-step", stepsWrap);
  let activeStep: TourStepId = "modes";
  let currentFormat: DocumentFormat = "mdx";
  let editor: EditorController | null = null;
  let uploading = false;

  const renderBar = () => {
    bar.replaceChildren();
    if (activeStep === "modes") {
      const modes: EditorMode[] = ["wysiwyg", "source", "split"];
      const activeMode = editor?.getMode() ?? "split";
      const seg = h("div", { class: "segmented segmented-sm", role: "radiogroup" });
      seg.style.setProperty("--n", String(modes.length));
      modes.forEach((m, i) => {
        const on = m === activeMode;
        if (on) seg.style.setProperty("--i", String(i));
        const btn = h("button", {
          type: "button",
          role: "radio",
          "aria-checked": String(on),
          text: m === "wysiwyg" ? "WYSIWYG" : m === "source" ? "Source" : "Split",
        });
        btn.addEventListener("click", () => {
          if (!editor) return;
          editor.setMode(m, { force: true });
          seg.style.setProperty("--i", String(i));
          $$('[role="radio"]', seg).forEach((b, j) => b.setAttribute("aria-checked", String(j === i)));
        });
        seg.append(btn);
      });
      seg.append(h("span", { class: "segmented-thumb", "aria-hidden": "true" }));
      bar.append(seg);
    } else if (activeStep === "assets") {
      const btn = h("button", { type: "button", class: "btn btn-small btn-primary", text: t("tour.upload") });
      const meterFill = h("span");
      const meter = h("div", { class: "upload-meter", "aria-hidden": "true" }, meterFill);
      const status = h("span", { class: "upload-status", text: "0%" });

      btn.addEventListener("click", async () => {
        if (!editor || uploading) return;
        uploading = true;
        btn.disabled = true;
        btn.textContent = t("tour.uploading");
        meterFill.style.setProperty("--p", "0");
        status.textContent = "0%";

        const offProg = editor.on("uploadProgress", ({ fraction }) => {
          meterFill.style.setProperty("--p", String(fraction));
          status.textContent = `${Math.round(fraction * 100)}%`;
        });
        const offEnd = editor.on("uploadEnd", () => {
          meterFill.style.setProperty("--p", "1");
          status.textContent = "100%";
          btn.textContent = t("tour.uploaded");
          uploading = false;
          btn.disabled = false;
          offProg();
          offEnd();
        });

        try {
          const file = await makeDemoImage();
          if (editor.getMode() !== "wysiwyg") editor.setMode("wysiwyg", { force: true });
          editor.focus();
          const pm = editor.root.querySelector<HTMLElement>(".ProseMirror");
          const pasted = pm ? pasteFiles(pm, [file]) : false;
          if (!pasted) {
            // Fallback direct adapter upload + markdown insert
            const adapter = createMockAssets({ durationMs: 1200 });
            const ref = await adapter.upload!(file, {
              kind: "image",
              signal: new AbortController().signal,
              onProgress: (p) => {
                meterFill.style.setProperty("--p", String(p));
                status.textContent = `${Math.round(p * 100)}%`;
              },
            });
            editor.insertMarkdown(`\n\n![${ref.alt ?? "raasta"}](${ref.url})\n`);
            meterFill.style.setProperty("--p", "1");
            status.textContent = "100%";
            btn.textContent = t("tour.uploaded");
            uploading = false;
            btn.disabled = false;
            offProg();
            offEnd();
          }
        } catch {
          uploading = false;
          btn.disabled = false;
          btn.textContent = t("tour.upload");
          offProg();
          offEnd();
        }
      });

      bar.append(btn, meter, status);
    } else if (activeStep === "formats") {
      const fmts: DocumentFormat[] = ["mdx", "md"];
      const seg = h("div", { class: "segmented segmented-sm", role: "radiogroup" });
      seg.style.setProperty("--n", "2");
      fmts.forEach((f, i) => {
        const on = f === currentFormat;
        if (on) seg.style.setProperty("--i", String(i));
        const btn = h("button", {
          type: "button",
          role: "radio",
          "aria-checked": String(on),
          text: f === "mdx" ? ".mdx" : ".md",
        });
        btn.addEventListener("click", () => {
          currentFormat = f;
          seg.style.setProperty("--i", String(i));
          $$('[role="radio"]', seg).forEach((b, j) => b.setAttribute("aria-checked", String(j === i)));
          if (editor) {
            editor.updateOptions({ format: f });
            editor.setValue(f === "mdx" ? TOUR_DOCS.formats : TOUR_FORMAT_MD_DOC, { emit: false, markClean: true });
          }
        });
        seg.append(btn);
      });
      seg.append(h("span", { class: "segmented-thumb", "aria-hidden": "true" }));
      bar.append(seg);
    } else {
      const labelMap: Partial<Record<TourStepId, string>> = {
        input: "# · > · - [ ] · **bold** · ```",
        tables: "Tab · Shift+Tab · GFM",
        math: "$…$ · $$…$$ · KaTeX · Mermaid",
        mdx: "<Note /> · <Stat /> · <Kbd />",
        security: "hast-util-sanitize · 0 eval",
      };
      const lbl = labelMap[activeStep];
      if (lbl) bar.append(h("span", { class: "stage-label", dir: "ltr", text: lbl }));
    }
  };

  const applyStepToEditor = (ed: EditorController, step: TourStepId) => {
    const mode: EditorMode = step === "modes" || step === "security" ? "split" : "wysiwyg";
    const fmt: DocumentFormat = step === "formats" ? currentFormat : "mdx";
    const value = step === "formats" && fmt === "md" ? TOUR_FORMAT_MD_DOC : TOUR_DOCS[step];
    ed.updateOptions({
      format: fmt,
      features: {
        math: true,
        mermaid: true,
        gfmTables: true,
        inputRules: true,
        customJsx: fmt === "mdx",
      },
    });
    if (ed.getMode() !== mode) ed.setMode(mode, { force: true });
    ed.setValue(value, { emit: false, markClean: true });
  };

  const selectStep = (step: TourStepId, focusTab = false) => {
    activeStep = step;
    const updateDom = () => {
      for (const btn of stepBtns) {
        const on = btn.dataset.step === step;
        btn.setAttribute("aria-selected", String(on));
        btn.tabIndex = on ? 0 : -1;
        if (on) {
          stage.setAttribute("aria-labelledby", btn.id);
          if (focusTab) btn.focus();
        }
      }
      renderBar();
      if (editor) applyStepToEditor(editor, step);
    };

    stage.style.viewTransitionName = "tour-stage";
    void transition("tab", updateDom).finally(() => {
      stage.style.viewTransitionName = "";
      stage.parentElement?.scrollIntoView({ block: "nearest" });
    });
  };

  for (const btn of stepBtns) {
    btn.addEventListener("click", () => {
      const step = btn.dataset.step as TourStepId | undefined;
      if (step && VALID_STEPS.includes(step)) selectStep(step);
    });
    btn.addEventListener("keydown", (e) => {
      const idx = stepBtns.indexOf(btn);
      let nextIdx = -1;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") nextIdx = (idx + 1) % stepBtns.length;
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") nextIdx = (idx - 1 + stepBtns.length) % stepBtns.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = stepBtns.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        selectStep(stepBtns[nextIdx]!.dataset.step as TourStepId, true);
      }
    });
  }

  renderBar();
  onLocaleChange(renderBar);

  whenNear(editorHost, () => {
    void mountEditor(editorHost, {
      preset: "cms",
      mode: "split",
      value: TOUR_DOCS[activeStep],
      assets: createMockAssets({ durationMs: 1400 }),
      layout: { height: "100%", minHeight: "100%" },
      onReady(ed) {
        editor = ed;
        ed.on("modeChange", () => {
          if (activeStep === "modes") renderBar();
        });
        applyStepToEditor(ed, activeStep);
        renderBar();
      },
    });
  });
}
