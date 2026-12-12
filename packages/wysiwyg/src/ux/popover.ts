import type { EditorView } from "prosemirror-view";
import type { TextDirection } from "@raasta/core";

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PlaceOptions {
  /** Preferred side; flips when there is not enough room. */
  side: "top" | "bottom";
  /** Inline alignment relative to the anchor, resolved against `dir`. */
  align: "start" | "center" | "end";
  dir: TextDirection;
  gap?: number;
  boundary: Box;
}

/**
 * Host for floating UI: the editor root (so CSS variables and container
 * queries apply) or the view's parent when used standalone.
 */
export function floatingHost(view: EditorView): HTMLElement {
  const dom = view.dom as HTMLElement;
  return (dom.closest(".rst-editor") as HTMLElement | null) ?? dom.parentElement ?? dom.ownerDocument.body;
}

/** Keep floating controls off the toolbar and status bar, even on the first and last lines. */
export function boundaryFor(view: EditorView): Box {
  const dom = view.dom as HTMLElement;
  const win = dom.ownerDocument.defaultView;
  const vw = win?.innerWidth || dom.ownerDocument.documentElement.clientWidth || 1024;
  const vh = win?.innerHeight || dom.ownerDocument.documentElement.clientHeight || 768;
  const viewport: Box = { left: 0, top: 0, right: vw, bottom: vh };
  const root = dom.closest<HTMLElement>(".rst-main, .rst-editor");
  if (!root) return viewport;
  const r = root.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return viewport;
  return {
    left: Math.max(viewport.left, r.left),
    right: Math.min(viewport.right, r.right),
    top: Math.max(viewport.top, r.top),
    bottom: Math.min(viewport.bottom, r.bottom),
  };
}

export function mountFloating(view: EditorView, el: HTMLElement): void {
  if (el.parentNode) return;
  el.style.position = "absolute";
  el.style.left = "0px";
  el.style.top = "0px";
  floatingHost(view).appendChild(el);
}

/** Pure placement math in viewport coordinates; exported for tests. */
export function computePlacement(
  anchor: Box,
  size: { width: number; height: number },
  opts: PlaceOptions,
): { x: number; y: number; side: "top" | "bottom" } {
  const gap = opts.gap ?? 6;
  const b = opts.boundary;
  const roomAbove = anchor.top - b.top;
  const roomBelow = b.bottom - anchor.bottom;
  let side = opts.side;
  if (side === "top" && roomAbove < size.height + gap && roomBelow > roomAbove) side = "bottom";
  else if (side === "bottom" && roomBelow < size.height + gap && roomAbove > roomBelow) side = "top";
  let y = side === "top" ? anchor.top - gap - size.height : anchor.bottom + gap;
  if (b.bottom - b.top >= size.height + 8) y = Math.max(b.top + 4, Math.min(y, b.bottom - size.height - 4));

  const atStartEdge = (opts.align === "start") === (opts.dir === "ltr");
  let x: number;
  if (opts.align === "center") x = (anchor.left + anchor.right) / 2 - size.width / 2;
  else if (atStartEdge) x = anchor.left;
  else x = anchor.right - size.width;
  x = Math.min(x, b.right - size.width - 4);
  x = Math.max(x, b.left + 4);
  return { x, y, side };
}

/** Convert viewport coordinates to the element's absolute-positioning space. */
function toLocal(el: HTMLElement, x: number, y: number): { x: number; y: number } {
  const op = el.offsetParent as HTMLElement | null;
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  if (!op || (op === doc.body && win?.getComputedStyle(op).position === "static")) {
    return { x: x + (win?.scrollX ?? 0), y: y + (win?.scrollY ?? 0) };
  }
  const r = op.getBoundingClientRect();
  return { x: x - r.left - op.clientLeft + op.scrollLeft, y: y - r.top - op.clientTop + op.scrollTop };
}

export function placeFloating(el: HTMLElement, anchor: Box, opts: PlaceOptions): "top" | "bottom" {
  const size = { width: el.offsetWidth, height: el.offsetHeight };
  const p = computePlacement(anchor, size, opts);
  const local = toLocal(el, p.x, p.y);
  el.style.left = `${Math.round(local.x)}px`;
  el.style.top = `${Math.round(local.y)}px`;
  el.dataset.side = p.side;
  return p.side;
}

/** Caret / range box from ProseMirror coordinates; null when layout is unavailable. */
export function rangeBox(view: EditorView, from: number, to = from): Box | null {
  try {
    const a = view.coordsAtPos(from);
    const b = to === from ? a : view.coordsAtPos(to);
    return {
      left: Math.min(a.left, b.left),
      right: Math.max(a.right, b.right),
      top: Math.min(a.top, b.top),
      bottom: Math.max(a.bottom, b.bottom),
    };
  } catch {
    return null;
  }
}

/** Re-run `fn` while any ancestor scrolls or the window resizes. Returns a disposer. */
export function trackViewport(view: EditorView, fn: () => void): () => void {
  const win = (view.dom as HTMLElement).ownerDocument.defaultView;
  if (!win) return () => {};
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = win.requestAnimationFrame
      ? win.requestAnimationFrame(() => {
          frame = 0;
          fn();
        })
      : 0;
    if (!win.requestAnimationFrame) fn();
  };
  win.addEventListener("scroll", schedule, true);
  win.addEventListener("resize", schedule);
  return () => {
    win.removeEventListener("scroll", schedule, true);
    win.removeEventListener("resize", schedule);
    if (frame && win.cancelAnimationFrame) win.cancelAnimationFrame(frame);
  };
}

/** Keep node editors inside the visible main pane while retaining their node-view event boundary. */
export function trackNodePopover(view: EditorView, anchor: HTMLElement, panel: HTMLElement): () => void {
  const position = () => {
    if (!panel.isConnected) return;
    const boundary = boundaryFor(view);
    const width = Math.max(0, boundary.right - boundary.left - 10);
    const height = Math.max(0, boundary.bottom - boundary.top - 10);
    panel.style.maxWidth = `${width}px`;
    panel.style.minWidth = `min(16rem, ${width}px)`;
    panel.style.maxHeight = `min(26rem, ${height}px)`;
    panel.style.right = "auto";
    placeFloating(panel, anchor.getBoundingClientRect(), {
      side: "bottom", align: "start", dir: panel.dir === "rtl" ? "rtl" : "ltr", boundary,
    });
  };
  position();
  const stop = trackViewport(view, position);
  const Observer = panel.ownerDocument.defaultView?.ResizeObserver;
  const resize = Observer && new Observer(position);
  resize?.observe(floatingHost(view));
  resize?.observe(anchor);
  resize?.observe(panel);
  return () => {
    resize?.disconnect();
    stop();
  };
}

let idCounter = 0;
export function uid(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter.toString(36)}`;
}
