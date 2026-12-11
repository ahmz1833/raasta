import type { EditorController } from "@raasta/core";
import { FIT_DOC } from "../demo/docs";
import { locale, onLocaleChange } from "../i18n";
import { $, $$ } from "../lib/dom";
import { mountEditor } from "../lib/editor";
import { highlight } from "../lib/highlight";
import { whenNear } from "../lib/motion";
import { onThemeChange, theme } from "../lib/theme";

type SurfaceName = "paper" | "sepia" | "ink";

interface ThemeVars {
  hue: number;
  radius: number;
  size: number;
  surface: SurfaceName;
}

const DEFAULTS: ThemeVars = {
  hue: 176,
  radius: 10,
  size: 16,
  surface: "paper",
};

const SURFACES: Record<
  SurfaceName,
  { bg: string; surface: string; surface2: string; fg: string; muted: string; border: string; accentFg: string; accentL: number }
> = {
  paper: {
    bg: "#fffdf9",
    surface: "#f9f6ef",
    surface2: "#efeadf",
    fg: "#15191f",
    muted: "#636a75",
    border: "#e3ddd0",
    accentFg: "#fffdf9",
    accentL: 0.54,
  },
  sepia: {
    bg: "#f7f0e2",
    surface: "#efe5d2",
    surface2: "#e6d8be",
    fg: "#2d2318",
    muted: "#6f5d47",
    border: "#d9c8ab",
    accentFg: "#fffaf0",
    accentL: 0.5,
  },
  ink: {
    bg: "#13171e",
    surface: "#1a2029",
    surface2: "#222936",
    fg: "#eceae4",
    muted: "#959ca7",
    border: "#2a3340",
    accentFg: "#081718",
    accentL: 0.76,
  },
};

export function initFit(): void {
  const stage = $("#fit-stage");
  const frame = $("#fit-frame");
  const editorHost = $("#fit-editor");
  const handle = $("#fit-handle");
  const readout = $("#fit-readout");
  const mark = $("#fit-mark");

  if (!stage || !frame || !editorHost || !handle || !readout) return;

  const MIN_W = 320;
  let currentW: number | null = null;
  let editor: EditorController | null = null;

  const maxWidth = () => Math.max(MIN_W, Math.floor(stage.clientWidth));

  const updateReadout = (w: number) => {
    const collapsed = w < 720;
    const isFa = locale() === "fa";
    const status = collapsed
      ? isFa
        ? "نمای دوبخشی ← زبانه‌ها"
        : "split → tabs"
      : isFa
        ? "نمای دوبخشی کامل"
        : "split side-by-side";
    readout.replaceChildren();
    const b = document.createElement("b");
    b.textContent = `${w}px`;
    readout.append(b, ` · ${status}`);
    handle.setAttribute("aria-valuemax", String(maxWidth()));
    handle.setAttribute("aria-valuenow", String(w));
    if (mark) {
      mark.hidden = maxWidth() < 740;
      mark.style.setProperty("--mark", "720px");
    }
  };

  const applyWidth = (w: number) => {
    const clamped = Math.round(Math.min(maxWidth(), Math.max(MIN_W, w)));
    currentW = clamped;
    frame.style.setProperty("--w", `${clamped}px`);
    updateReadout(clamped);
  };

  // Dragging
  let dragStartX = 0;
  let dragStartW = 0;

  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    frame.classList.add("is-dragging");
    dragStartX = e.clientX;
    dragStartW = frame.getBoundingClientRect().width;
  });

  handle.addEventListener("pointermove", (e) => {
    if (!frame.classList.contains("is-dragging")) return;
    applyWidth(dragStartW + (e.clientX - dragStartX));
  });

  const endDrag = () => frame.classList.remove("is-dragging");
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  // Keyboard slider
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 80 : 24;
    const cur = currentW ?? maxWidth();
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      applyWidth(cur - step);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      applyWidth(cur + step);
    } else if (e.key === "Home") {
      e.preventDefault();
      applyWidth(MIN_W);
    } else if (e.key === "End") {
      e.preventDefault();
      applyWidth(maxWidth());
    }
  });

  const syncToContainer = () => {
    const mw = maxWidth();
    const target = currentW == null ? mw : Math.min(currentW, mw);
    frame.style.setProperty("--w", `${target}px`);
    updateReadout(Math.round(target));
  };

  const ro = new ResizeObserver(syncToContainer);
  ro.observe(stage);
  syncToContainer();
  onLocaleChange(() => updateReadout(Math.round(currentW ?? maxWidth())));

  // Live CSS-variable palette tweaker
  const hueInput = $<HTMLInputElement>("#th-hue");
  const swatch = $("#th-swatch");
  const radiusInput = $<HTMLInputElement>("#th-radius");
  const radiusOut = $("#th-radius-out");
  const sizeInput = $<HTMLInputElement>("#th-size");
  const sizeOut = $("#th-size-out");
  const surfaceGroup = $("#th-surface");
  const resetBtn = $<HTMLButtonElement>("#th-reset");
  const cssCode = $("#th-css-code");

  const state: ThemeVars = {
    ...DEFAULTS,
    surface: theme() === "dark" ? "ink" : "paper",
  };
  let userPickedSurface = false;

  const applyThemeVars = () => {
    const pal = SURFACES[state.surface];
    const accent = `oklch(${pal.accentL} 0.14 ${state.hue})`;
    const selection = `oklch(${pal.accentL} 0.14 ${state.hue} / 0.22)`;

    if (swatch) swatch.style.setProperty("--swatch", accent);
    if (radiusOut) radiusOut.textContent = `${state.radius}px`;
    if (sizeOut) sizeOut.textContent = `${state.size}px`;

    const vars: Record<string, string> = {
      "--rst-bg": pal.bg,
      "--rst-surface": pal.surface,
      "--rst-surface-2": pal.surface2,
      "--rst-fg": pal.fg,
      "--rst-fg-muted": pal.muted,
      "--rst-border": pal.border,
      "--rst-accent": accent,
      "--rst-accent-fg": pal.accentFg,
      "--rst-selection": selection,
      "--rst-radius": `${state.radius}px`,
      "--rst-font-size": `${state.size}px`,
    };

    const target = editor?.root ?? editorHost;
    for (const [k, v] of Object.entries(vars)) target.style.setProperty(k, v);
    frame.style.borderRadius = `${state.radius}px`;

    if (surfaceGroup) {
      const btns = $$<HTMLButtonElement>('[role="radio"]', surfaceGroup);
      surfaceGroup.style.setProperty("--n", String(btns.length));
      btns.forEach((b, i) => {
        const on = b.dataset.surface === state.surface;
        b.setAttribute("aria-checked", String(on));
        if (on) surfaceGroup.style.setProperty("--i", String(i));
      });
    }

    if (cssCode) {
      const snippet = `.rst-editor {
  --rst-bg: ${pal.bg};
  --rst-surface: ${pal.surface};
  --rst-fg: ${pal.fg};
  --rst-border: ${pal.border};
  --rst-accent: ${accent};
  --rst-radius: ${state.radius}px;
  --rst-font-size: ${state.size}px;
}`;
      cssCode.replaceChildren(highlight(snippet, "css"));
    }
  };

  hueInput?.addEventListener("input", () => {
    state.hue = Number(hueInput.value);
    applyThemeVars();
  });
  radiusInput?.addEventListener("input", () => {
    state.radius = Number(radiusInput.value);
    applyThemeVars();
  });
  sizeInput?.addEventListener("input", () => {
    state.size = Number(sizeInput.value);
    applyThemeVars();
  });

  if (surfaceGroup) {
    for (const btn of $$<HTMLButtonElement>('[role="radio"]', surfaceGroup)) {
      btn.addEventListener("click", () => {
        userPickedSurface = true;
        state.surface = (btn.dataset.surface as SurfaceName) ?? "paper";
        applyThemeVars();
      });
    }
  }

  resetBtn?.addEventListener("click", () => {
    userPickedSurface = false;
    state.hue = DEFAULTS.hue;
    state.radius = DEFAULTS.radius;
    state.size = DEFAULTS.size;
    state.surface = theme() === "dark" ? "ink" : "paper";
    if (hueInput) hueInput.value = String(state.hue);
    if (radiusInput) radiusInput.value = String(state.radius);
    if (sizeInput) sizeInput.value = String(state.size);
    applyThemeVars();
  });

  onThemeChange((next) => {
    if (!userPickedSurface) {
      state.surface = next === "dark" ? "ink" : "paper";
      applyThemeVars();
    }
  });

  applyThemeVars();

  // Lazy-mount split editor inside the resizable frame
  whenNear(editorHost, () => {
    void mountEditor(editorHost, {
      preset: "cms",
      mode: "split",
      value: FIT_DOC,
      layout: { height: "100%", minHeight: "100%", splitCollapseWidthPx: 720 },
      onReady(ed) {
        editor = ed;
        applyThemeVars();
      },
    });
  });
}
