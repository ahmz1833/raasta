import { createPreview, type PreviewHandle, type RenderOptions } from "@raasta/renderer";
import type { EditorEngine } from "@raasta/core";
import { h } from "./dom.js";

export interface SplitHost {
  doc: Document;
  t(key: string, params?: Record<string, string | number>): string;
  ratio: number;
  scrollSync: boolean;
  renderOptions(): RenderOptions;
  getValue(): string;
  engine(): EditorEngine | null;
  onRatio(r: number): void;
}

const ECHO_MS = 180;

// A shared top line cannot align the ends of panes with different wrapping and block heights.
function scrollEdge(el?: HTMLElement): "start" | "end" | undefined {
  if (!el || !el.clientHeight) return;
  const max = el.scrollHeight - el.clientHeight;
  if (max <= 1) return;
  if (el.scrollTop <= 1) return "start";
  if (el.scrollTop >= max - 1) return "end";
}

/** Source engine + live preview, with a draggable divider and a tabbed layout for narrow containers. */
export class SplitView {
  readonly el: HTMLElement;
  readonly sourcePane: HTMLElement;
  readonly preview: PreviewHandle;
  private divider: HTMLElement;
  private tabs: HTMLElement;
  private ratio: number;
  private collapsed = false;
  private tab: "source" | "preview" = "source";
  private offEngineScroll: (() => void) | null = null;
  private offPreviewScroll: () => void;
  private lead: { side: "engine" | "preview"; at: number } | null = null;
  private selectedLine: number | null = null;
  private dragCleanup: (() => void) | null = null;
  scrollSync: boolean;

  constructor(private host: SplitHost) {
    const { doc, t } = host;
    this.ratio = clamp(host.ratio);
    this.scrollSync = host.scrollSync;
    this.el = h(doc, "div", { class: "rst-split", "data-collapsed": "false", "data-tab": "source" });
    this.tabs = h(doc, "div", { class: "rst-split-tabs", role: "tablist" });
    for (const tab of ["source", "preview"] as const) {
      const b = h(
        doc,
        "button",
        { type: "button", role: "tab", class: "rst-split-tab", "data-split-tab": tab, "aria-selected": String(tab === "source") },
        t(tab === "source" ? "mode.source" : "mode.preview"),
      );
      b.addEventListener("click", () => this.setTab(tab));
      this.tabs.append(b);
    }
    this.sourcePane = h(doc, "div", { class: "rst-split-pane rst-split-source", role: "tabpanel" });
    this.divider = h(doc, "div", {
      class: "rst-split-divider",
      role: "separator",
      tabindex: 0,
      "aria-orientation": "vertical",
      "aria-label": t("shell.splitResize"),
      "aria-valuemin": 15,
      "aria-valuemax": 85,
    });
    const previewPane = h(doc, "div", { class: "rst-split-pane rst-split-preview", role: "tabpanel" });
    this.el.append(this.tabs, this.sourcePane, this.divider, previewPane);
    this.preview = createPreview(previewPane, host.renderOptions());
    this.preview.update(host.getValue());
    this.preview.flush();
    this.applyRatio();
    this.divider.addEventListener("pointerdown", (e) => this.startDrag(e));
    this.divider.addEventListener("keydown", (e) => this.onDividerKey(e));
    this.offPreviewScroll = this.preview.onScroll((line) => this.fromPreview(line));
    this.preview.onSourceSelect((line, intent) => {
      if (this.collapsed && this.tab === "preview") {
        this.selectedLine = line;
        if (intent === "open") this.setTab("source");
        return;
      }
      // Keep the browser selection in the preview so the user can still copy it.
      this.lead = { side: "preview", at: Date.now() };
      this.host.engine()?.setCursorLine(line);
    });
  }

  /** Call after the engine is (re)attached so its scroll feeds the preview. */
  attachEngine(engine: EditorEngine | null) {
    this.offEngineScroll?.();
    this.offEngineScroll = engine?.onScroll?.((line) => this.fromEngine(line)) ?? null;
  }

  private claim(side: "engine" | "preview"): boolean {
    const now = Date.now();
    if (this.lead && this.lead.side !== side && now - this.lead.at < ECHO_MS) return false;
    this.lead = { side, at: now };
    return true;
  }

  private fromEngine(line: number) {
    if (!this.scrollSync || this.collapsed || !this.claim("engine")) return;
    this.preview.scrollToLine(line, scrollEdge(this.host.engine()?.scrollDOM));
  }

  private fromPreview(line: number) {
    if (!this.scrollSync || this.collapsed || !this.claim("preview")) return;
    const engine = this.host.engine();
    const edge = scrollEdge(this.preview.dom);
    if (edge && engine?.scrollDOM) {
      engine.scrollDOM.scrollTop = edge === "start" ? 0 : engine.scrollDOM.scrollHeight;
    } else {
      engine?.scrollToLine(Math.max(1, Math.floor(line)));
    }
  }

  update(value: string) {
    this.selectedLine = null;
    this.preview.update(value);
  }

  setRenderOptions(o: RenderOptions) {
    this.preview.setOptions(o);
  }

  getRatio() {
    return this.ratio;
  }

  private applyRatio() {
    this.el.style.setProperty("--rst-split-ratio", String(this.ratio));
    this.divider.setAttribute("aria-valuenow", String(Math.round(this.ratio * 100)));
  }

  setRatio(r: number) {
    this.ratio = clamp(r);
    this.applyRatio();
    this.host.onRatio(this.ratio);
  }

  private startDrag(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.dragCleanup?.();
    const rect = this.el.getBoundingClientRect();
    if (!rect.width) return;
    const rtl = getComputedStyle(this.el).direction === "rtl";
    const doc = this.host.doc;
    // Rewrapping thousands of blocks on every pointer event stalls the next frame.
    const deferLayout = this.host.getValue().length >= 32_000;
    const initial = this.ratio;
    let pending = initial;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const delta = (ev.clientX - e.clientX) * (rtl ? -1 : 1);
      const next = clamp(initial + delta / rect.width);
      if (next === pending) return;
      pending = next;
      if (deferLayout) {
        const shift = (pending - initial) * rect.width * (rtl ? -1 : 1);
        this.divider.style.transform = `translateX(${shift}px)`;
        this.divider.setAttribute("aria-valuenow", String(Math.round(pending * 100)));
      } else {
        this.setRatio(pending);
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      this.dragCleanup?.();
      if (ev.type === "pointercancel") this.setRatio(initial);
      else if (pending !== this.ratio) this.setRatio(pending);
    };
    const cancel = () => this.dragCleanup?.();
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", up);
    doc.defaultView?.addEventListener("blur", cancel);
    this.el.dataset.dragging = "true";
    this.dragCleanup = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", up);
      doc.defaultView?.removeEventListener("blur", cancel);
      this.divider.style.removeProperty("transform");
      this.divider.setAttribute("aria-valuenow", String(Math.round(this.ratio * 100)));
      delete this.el.dataset.dragging;
      this.dragCleanup = null;
    };
  }

  private onDividerKey(e: KeyboardEvent) {
    const rtl = getComputedStyle(this.el).direction === "rtl";
    const step = e.shiftKey ? 0.1 : 0.02;
    let d = 0;
    if (e.key === "ArrowLeft") d = rtl ? step : -step;
    else if (e.key === "ArrowRight") d = rtl ? -step : step;
    else if (e.key === "Home") return this.setRatio(0.15);
    else if (e.key === "End") return this.setRatio(0.85);
    if (d) {
      e.preventDefault();
      this.setRatio(this.ratio + d);
    }
  }

  setCollapsed(collapsed: boolean) {
    if (collapsed === this.collapsed) return;
    this.collapsed = collapsed;
    this.el.dataset.collapsed = String(collapsed);
    if (!collapsed) {
      this.tab = "source";
      this.el.dataset.tab = "source";
      this.syncTabs();
      if (this.selectedLine != null) this.host.engine()?.setCursorLine(this.selectedLine);
      this.selectedLine = null;
    }
  }

  isCollapsed() {
    return this.collapsed;
  }

  getTab() {
    return this.tab;
  }

  setTab(tab: "source" | "preview") {
    if (tab === this.tab) return;
    const engine = this.host.engine();
    if (tab === "preview") {
      this.selectedLine = null;
      const line = engine?.getTopLine() ?? 1;
      this.preview.update(this.host.getValue());
      this.preview.flush();
      this.tab = tab;
      this.el.dataset.tab = tab;
      this.preview.scrollToLine(line);
    } else {
      const line = this.preview.getTopLine();
      this.tab = tab;
      this.el.dataset.tab = tab;
      // Engine stayed mounted while hidden, so its cursor and history are intact.
      if (this.selectedLine != null) engine?.setCursorLine(this.selectedLine);
      else engine?.scrollToLine(Math.max(1, Math.floor(line)));
      this.selectedLine = null;
      engine?.focus();
    }
    this.syncTabs();
  }

  private syncTabs() {
    for (const b of this.tabs.querySelectorAll<HTMLElement>("[data-split-tab]"))
      b.setAttribute("aria-selected", String(b.dataset.splitTab === this.tab));
  }

  destroy() {
    this.dragCleanup?.();
    this.offEngineScroll?.();
    this.offPreviewScroll();
    this.preview.destroy();
    this.el.remove();
  }
}

function clamp(r: number): number {
  if (!Number.isFinite(r)) return 0.5;
  return Math.min(0.85, Math.max(0.15, r));
}
