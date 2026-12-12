import { observeSelection, type SourceSelect } from "./preview-selection.js";
import type { Root, RootContent } from "mdast";
import type { TextDirection } from "@raasta/core";
import { resolveRenderContext, type RenderContext, type RenderOptions } from "./options.js";
import { buildHast, parseInput } from "./render.js";
import { destroyMounted, hastToFragment, hydrate, type MountedComponent } from "./dom.js";

export interface PreviewHandle {
  readonly dom: HTMLElement;
  update(source: string): void;
  /** Interpolate fractional lines inside tall blocks, or align an exact viewport edge. */
  scrollToLine(line: number, edge?: "start" | "end"): void;
  getTopLine(): number;
  onScroll(cb: (topLine: number) => void): () => void;
  onSourceSelect(cb: SourceSelect): () => void;
  setOptions(options: RenderOptions): void;
  destroy(): void;
  /** Additive (Track D): render a pending `update()` synchronously. */
  flush(): void;
}

interface Block {
  key: string;
  type: string;
  nodes: ChildNode[];
  mounted: MountedComponent[];
  startLine: number;
  endLine: number;
  startOffset: number;
  endOffset: number;
  fallbackDir: TextDirection;
  lastDir: TextDirection;
}

interface Anchor {
  line: number;
  end: number;
  top: number;
  bottom: number;
}

const SMALL_DOC_CHARS = 4_000;
const FAST_RENDER_MS = 12;
const DEBOUNCE_MIN_MS = 120;
const DEBOUNCE_MAX_MS = 300;
const IDLE_TIMEOUT_MS = 250;
const FRAME_BUDGET_MS = 12;

const scheduleFrame: (cb: () => void) => () => void =
  typeof requestAnimationFrame === "function"
    ? (cb) => {
        const id = requestAnimationFrame(cb);
        return () => cancelAnimationFrame(id);
      }
    : (cb) => {
        const id = setTimeout(cb, 16);
        return () => clearTimeout(id);
      };

function scheduleIdle(delayMs: number, cb: () => void): () => void {
  let idleCancel: (() => void) | null = null;
  const timer = setTimeout(() => {
    const ric = (globalThis as { requestIdleCallback?: (fn: () => void, opts?: { timeout?: number }) => number; cancelIdleCallback?: (id: number) => void }).requestIdleCallback;
    const cic = (globalThis as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (typeof ric === "function") {
      const id = ric(() => {
        idleCancel = null;
        cb();
      }, { timeout: IDLE_TIMEOUT_MS });
      idleCancel = () => cic?.(id);
    } else {
      cb();
    }
  }, delayMs);
  return () => {
    clearTimeout(timer);
    idleCancel?.();
    idleCancel = null;
  };
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function hasGlobalRefs(tree: Root, rawHtml: boolean): boolean {
  if (tree.children.some((c) => (rawHtml && c.type === "html") || c.type === "footnoteDefinition")) return true;
  let found = false;
  const walk = (n: { type: string; children?: unknown[] }) => {
    if (found) return;
    if (n.type === "footnoteReference") found = true;
    else if (n.children) for (const c of n.children) walk(c as typeof n);
  };
  walk(tree as never);
  return found;
}

function shiftLines(nodes: Node[], delta: number): void {
  if (!delta) return;
  const bump = (el: Element) => {
    for (const attr of ["data-source-line", "data-source-end-line"]) {
      const v = el.getAttribute(attr);
      if (v != null) el.setAttribute(attr, String(Number(v) + delta));
    }
  };
  for (const n of nodes) {
    if (n.nodeType !== 1) continue;
    bump(n as Element);
    for (const el of (n as Element).querySelectorAll("[data-source-line]")) bump(el);
  }
}

interface PendingEntry {
  block: Block;
  startLine: number;
  endLine: number;
  startOffset: number;
  endOffset: number;
  reused: boolean;
}

interface RenderJob {
  source: string;
  children: RootContent[];
  defs: RootContent[];
  pool: Map<string, Block[]>;
  entries: PendingEntry[];
  index: number;
  fallback: TextDirection;
  startedAt: number;
}

export function createPreview(container: HTMLElement, options: RenderOptions = {}): PreviewHandle {
  const doc = container.ownerDocument;
  let opts: RenderOptions = { sourceLines: true, target: "editor", ...options };
  let ctx: RenderContext = resolveRenderContext(opts);

  const dom = doc.createElement("div");
  dom.className = "rst-preview";
  dom.tabIndex = 0;
  const content = doc.createElement("div");
  content.className = "rst-content";
  dom.append(content);
  container.append(dom);

  let blocks: Block[] = [];
  let blockMode = false;
  let globalSig: string | null = null;
  let rendered: string | null = null;
  let pending: string | null = null;
  let cancel: (() => void) | null = null;
  let activeJob: RenderJob | null = null;
  let cancelChunk: (() => void) | null = null;
  let lastRenderMs = 0;
  let followEnd = false;
  let lastScrollTop = dom.scrollTop;
  const selectionObservers = new Set<() => void>();
  const scrollListeners = new Set<(line: number) => void>();
  let cancelScroll: (() => void) | null = null;

  // Anchors are measured in content coordinates, independent of the scroll position.
  let measured: Anchor[] | null = null;
  const invalidateGeometry = () => { measured = null; };
  const Observer = doc.defaultView?.ResizeObserver;
  const resize = Observer && new Observer(() => {
    invalidateGeometry();
    // Pending renders and late images can change the last line after the source reached its end.
    if (followEnd && dom.clientHeight) setScrollTop(dom.scrollHeight);
  });
  resize?.observe(content);
  resize?.observe(dom);
  content.addEventListener("toggle", invalidateGeometry, true);
  content.addEventListener("load", invalidateGeometry, true);

  function applyContentAttrs() {
    content.setAttribute("dir", ctx.dir);
    if (ctx.lang) content.setAttribute("lang", ctx.lang);
    else content.removeAttribute("lang");
    dom.setAttribute("aria-label", ctx.messages["preview.label"] ?? "Preview");
  }
  applyContentAttrs();

  function renderBlock(
    tree: Root,
    type: string,
    fallback: TextDirection,
    key: string,
    startLine: number,
    endLine: number,
    startOffset: number,
    endOffset: number,
  ): Block {
    const { tree: hast, state, lastDir } = buildHast(tree, ctx, "dom", fallback);
    const frag = hastToFragment(hast, doc);
    const mounted = hydrate(frag, state, doc);
    return { key, type, nodes: [...frag.childNodes], mounted, startLine, endLine, startOffset, endOffset, fallbackDir: fallback, lastDir };
  }

  function clearBlocks() {
    for (const b of blocks) destroyMounted(b.mounted);
    blocks = [];
    blockMode = false;
  }

  function abortJob() {
    cancelChunk?.();
    cancelChunk = null;
    if (!activeJob) return;
    for (const entry of activeJob.entries) {
      if (!entry.reused) destroyMounted(entry.block.mounted);
    }
    activeJob = null;
  }

  function reconcile(next: Block[]) {
    invalidateGeometry();
    const scrollTop = dom.scrollTop;
    const keep = new Set<Node>();
    for (const b of next) for (const n of b.nodes) keep.add(n);
    for (const n of [...content.childNodes]) if (!keep.has(n)) n.remove();
    let cursor: ChildNode | null = content.firstChild;
    for (const b of next) {
      for (const n of b.nodes) {
        if (n === cursor) cursor = cursor.nextSibling;
        else content.insertBefore(n, cursor);
      }
    }
    blocks = next;
    if (dom.scrollTop !== scrollTop) dom.scrollTop = scrollTop;
  }

  function commitJob(job: RenderJob) {
    const next: Block[] = [];
    for (const entry of job.entries) {
      const b = entry.block;
      if (entry.reused) {
        shiftLines(b.nodes, entry.startLine - b.startLine);
        b.startLine = entry.startLine;
        b.endLine = entry.endLine;
        b.startOffset = entry.startOffset;
        b.endOffset = entry.endOffset;
      }
      next.push(b);
    }
    for (const list of job.pool.values()) for (const b of list) destroyMounted(b.mounted);
    rendered = job.source;
    blockMode = true;
    reconcile(next);
    lastRenderMs = nowMs() - job.startedAt;
    activeJob = null;
  }

  function stepJob(job: RenderJob, sync: boolean) {
    const sliceStart = sync ? 0 : nowMs();
    let processed = 0;
    while (job.index < job.children.length) {
      const child = job.children[job.index++]!;
      if (child.type === "definition" || child.type === ("yaml" as RootContent["type"])) continue;
      const start = child.position!.start;
      const end = child.position!.end;
      const startOffset = start.offset!;
      const endOffset = end.offset!;
      const key = `${job.fallback}\u0000${job.source.slice(startOffset, endOffset)}`;
      const reused = job.pool.get(key)?.shift();
      let block: Block;
      if (reused) {
        block = reused;
        job.entries.push({ block, startLine: start.line, endLine: end.line, startOffset, endOffset, reused: true });
      } else {
        block = renderBlock({ type: "root", children: [child, ...job.defs] }, child.type, job.fallback, key, start.line, end.line, startOffset, endOffset);
        job.entries.push({ block, startLine: start.line, endLine: end.line, startOffset, endOffset, reused: false });
      }
      job.fallback = block.lastDir;
      processed++;
      if (!sync && processed >= 1 && job.index < job.children.length && nowMs() - sliceStart >= FRAME_BUDGET_MS) {
        cancelChunk = scheduleFrame(() => {
          cancelChunk = null;
          if (activeJob === job) stepJob(job, false);
        });
        return;
      }
    }
    commitJob(job);
  }

  /** Fast path: when an inline edit stays inside a single paragraph/heading, re-parse only that block. */
  function tryPatchSingleBlock(prevSource: string, nextSource: string): boolean {
    if (!blockMode || !blocks.length || globalSig !== "") return false;
    const minLen = Math.min(prevSource.length, nextSource.length);
    let diffStart = 0;
    while (diffStart < minLen && prevSource.charCodeAt(diffStart) === nextSource.charCodeAt(diffStart)) diffStart++;
    let prevEnd = prevSource.length;
    let nextEnd = nextSource.length;
    while (prevEnd > diffStart && nextEnd > diffStart && prevSource.charCodeAt(prevEnd - 1) === nextSource.charCodeAt(nextEnd - 1)) {
      prevEnd--;
      nextEnd--;
    }
    const prevChanged = prevSource.slice(diffStart, prevEnd);
    const nextChanged = nextSource.slice(diffStart, nextEnd);
    if (prevChanged.includes("\n") || nextChanged.includes("\n")) return false;
    if (/(\[\^|\]:|<!--|-->|```|~~~|\$\$|<)/.test(nextChanged)) return false;

    let lo = 0;
    let hi = blocks.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const b = blocks[mid]!;
      if (diffStart < b.startOffset) hi = mid - 1;
      else if (diffStart > b.endOffset) lo = mid + 1;
      else {
        idx = mid;
        break;
      }
    }
    if (idx < 0) return false;
    const old = blocks[idx]!;
    if ((old.type !== "paragraph" && old.type !== "heading") || prevEnd > old.endOffset || !old.nodes.length) return false;

    const delta = nextSource.length - prevSource.length;
    const nextEndOffset = old.endOffset + delta;
    const nextSlice = nextSource.slice(old.startOffset, nextEndOffset);
    if (!nextSlice || /(\n\n|\[\^|\]:)/.test(nextSlice)) return false;

    const t0 = nowMs();
    const subTree = parseInput(nextSlice, ctx);
    if (subTree.children.length !== 1 || subTree.children[0]!.type !== old.type || hasGlobalRefs(subTree, ctx.rawHtml)) return false;

    const key = `${old.fallbackDir}\u0000${nextSlice}`;
    const nextBlock = renderBlock(subTree, old.type, old.fallbackDir, key, old.startLine, old.endLine, old.startOffset, nextEndOffset);
    if (nextBlock.lastDir !== old.lastDir) {
      destroyMounted(nextBlock.mounted);
      return false;
    }
    shiftLines(nextBlock.nodes, old.startLine - 1);

    const scrollTop = dom.scrollTop;
    const anchor = old.nodes[old.nodes.length - 1]!.nextSibling;
    for (const n of old.nodes) n.remove();
    destroyMounted(old.mounted);
    for (const n of nextBlock.nodes) content.insertBefore(n, anchor);
    invalidateGeometry();
    blocks[idx] = nextBlock;
    if (delta) {
      for (let i = idx + 1; i < blocks.length; i++) {
        blocks[i]!.startOffset += delta;
        blocks[i]!.endOffset += delta;
      }
    }
    rendered = nextSource;
    lastRenderMs = nowMs() - t0;
    if (dom.scrollTop !== scrollTop) dom.scrollTop = scrollTop;
    return true;
  }

  function render(source: string, sync: boolean) {
    abortJob();
    if (rendered != null && tryPatchSingleBlock(rendered, source)) return;

    const startedAt = nowMs();
    const tree = parseInput(source, ctx);
    const children = tree.children;
    const positioned = children.every((c) => c.position?.start.offset != null && c.position.end.offset != null);

    if (!positioned || hasGlobalRefs(tree, ctx.rawHtml)) {
      rendered = source;
      clearBlocks();
      globalSig = null;
      reconcile([renderBlock(tree, "root", ctx.dir, "", 1, 1, 0, source.length)]);
      lastRenderMs = nowMs() - startedAt;
      return;
    }

    const defs = children.filter((c) => c.type === "definition");
    const sig = defs.map((d) => source.slice(d.position!.start.offset, d.position!.end.offset)).join("\n");
    if (sig !== globalSig) {
      clearBlocks();
      globalSig = sig;
    }
    const pool = new Map<string, Block[]>();
    for (const b of blocks) {
      const list = pool.get(b.key);
      if (list) list.push(b);
      else pool.set(b.key, [b]);
    }

    const job: RenderJob = {
      source,
      children,
      defs,
      pool,
      entries: [],
      index: 0,
      fallback: ctx.dir,
      startedAt,
    };
    activeJob = job;
    stepJob(job, sync);
  }

  function flush() {
    cancel?.();
    cancel = null;
    if (pending != null) {
      const src = pending;
      pending = null;
      if (src !== rendered || activeJob) render(src, true);
      return;
    }
    if (activeJob) {
      cancelChunk?.();
      cancelChunk = null;
      stepJob(activeJob, true);
    }
  }

  function runAsync() {
    cancel = null;
    if (pending == null) return;
    const src = pending;
    pending = null;
    if (src !== rendered) render(src, false);
  }

  function anchors(): Anchor[] {
    if (measured) return measured;
    const base = dom.scrollTop - dom.getBoundingClientRect().top;
    const out: Anchor[] = [];
    for (const el of content.querySelectorAll<HTMLElement>("[data-source-line]")) {
      const r = el.getBoundingClientRect();
      if (r.height === 0 && r.width === 0) continue;
      const line = Number(el.getAttribute("data-source-line"));
      const end = Number(el.getAttribute("data-source-end-line") ?? line);
      out.push({ line, end: Math.max(line, end), top: r.top + base, bottom: r.top + base + r.height });
    }
    if (resize) measured = out;
    return out;
  }

  function lineToY(line: number): number {
    const list = anchors();
    let inside: Anchor | undefined;
    let prev: Anchor | undefined;
    let next: Anchor | undefined;
    for (const a of list) {
      if (a.line <= line && line < a.end + 1 && (!inside || a.line >= inside.line)) inside = a;
      if (a.end < line && (!prev || a.end > prev.end || (a.end === prev.end && a.bottom > prev.bottom))) prev = a;
      if (a.line > line && (!next || a.line < next.line)) next = a;
    }
    if (inside) return inside.top + ((line - inside.line) / (inside.end - inside.line + 1)) * (inside.bottom - inside.top);
    if (prev && next) {
      const gap = next.line - (prev.end + 1);
      return gap <= 0 ? next.top : prev.bottom + ((line - prev.end - 1) / gap) * (next.top - prev.bottom);
    }
    if (next) return next.line > 1 ? ((line - 1) / (next.line - 1)) * next.top : 0;
    if (prev) return prev.bottom;
    return 0;
  }

  function yToLine(y: number): number {
    const list = anchors();
    let inside: Anchor | undefined;
    let prev: Anchor | undefined;
    let next: Anchor | undefined;
    for (const a of list) {
      if (a.top <= y && y < a.bottom && (!inside || a.line >= inside.line)) inside = a;
      if (a.bottom <= y && (!prev || a.bottom >= prev.bottom)) prev = a;
      if (a.top > y && (!next || a.top < next.top)) next = a;
    }
    let line: number;
    if (inside) line = inside.line + ((y - inside.top) / (inside.bottom - inside.top)) * (inside.end - inside.line + 1);
    else if (prev && next) {
      const span = next.top - prev.bottom;
      line = prev.end + 1 + (span > 0 ? ((y - prev.bottom) / span) * (next.line - prev.end - 1) : 0);
    } else if (next) line = next.top > 0 ? 1 + (y / next.top) * (next.line - 1) : next.line;
    else if (prev) line = prev.end + 1;
    else line = 1;
    return Math.max(1, Math.floor(line));
  }

  function setScrollTop(y: number) {
    // Scroll events are asynchronous in browsers. Record the clamped value before they fire.
    lastScrollTop = y;
    dom.scrollTop = y;
    lastScrollTop = dom.scrollTop;
  }

  const onDomScroll = () => {
    const top = dom.scrollTop;
    if (Math.abs(top - lastScrollTop) < 0.5) return;
    followEnd = false;
    lastScrollTop = top;
    if (!scrollListeners.size || cancelScroll) return;
    cancelScroll = scheduleFrame(() => {
      cancelScroll = null;
      const line = yToLine(dom.scrollTop);
      for (const cb of scrollListeners) cb(line);
    });
  };
  dom.addEventListener("scroll", onDomScroll, { passive: true });

  return {
    dom,
    update(source) {
      if (source === pending || source === activeJob?.source) return;
      pending = source;
      abortJob();
      cancel?.();
      cancel = null;
      const replacingLargeDocument = (rendered?.length ?? 0) >= SMALL_DOC_CHARS;
      if (source.length < SMALL_DOC_CHARS && (replacingLargeDocument || lastRenderMs < FAST_RENDER_MS)) {
        cancel = scheduleFrame(runAsync);
      } else {
        const delay = Math.min(DEBOUNCE_MAX_MS, Math.max(DEBOUNCE_MIN_MS, Math.round(lastRenderMs * 1.5)));
        cancel = scheduleIdle(delay, runAsync);
      }
    },
    flush,
    scrollToLine(line, edge) {
      if (rendered == null || (pending != null && pending.length < SMALL_DOC_CHARS && lastRenderMs < FAST_RENDER_MS)) flush();
      followEnd = edge === "end";
      const y = edge === "start" ? 0 : edge === "end" ? dom.scrollHeight : Math.max(0, Math.round(lineToY(line)));
      setScrollTop(y);
    },
    getTopLine() {
      return yToLine(dom.scrollTop);
    },
    onScroll(cb) {
      scrollListeners.add(cb);
      return () => scrollListeners.delete(cb);
    },
    onSourceSelect(cb) {
      const stop = observeSelection(content, () => rendered, cb);
      selectionObservers.add(stop);
      return () => {
        stop();
        selectionObservers.delete(stop);
      };
    },
    setOptions(next) {
      opts = { ...opts, ...next };
      ctx = resolveRenderContext(opts);
      applyContentAttrs();
      followEnd = false;
      const src = pending ?? activeJob?.source ?? rendered;
      abortJob();
      clearBlocks();
      globalSig = null;
      rendered = null;
      content.replaceChildren();
      if (src != null) {
        pending = src;
        flush();
      }
    },
    destroy() {
      abortJob();
      cancel?.();
      cancelScroll?.();
      cancel = cancelScroll = null;
      resize?.disconnect();
      content.removeEventListener("toggle", invalidateGeometry, true);
      content.removeEventListener("load", invalidateGeometry, true);
      dom.removeEventListener("scroll", onDomScroll);
      clearBlocks();
      scrollListeners.clear();
      for (const stop of selectionObservers) stop();
      selectionObservers.clear();
      dom.remove();
    },
  };
}
