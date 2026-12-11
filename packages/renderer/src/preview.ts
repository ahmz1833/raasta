import type { Root, RootContent } from "mdast";
import type { TextDirection } from "@raasta/core";
import { resolveRenderContext, type RenderContext, type RenderOptions } from "./options.js";
import { buildHast, parseInput } from "./render.js";
import { destroyMounted, hastToFragment, hydrate, type MountedComponent } from "./dom.js";

export interface PreviewHandle {
  readonly dom: HTMLElement;
  update(source: string): void;
  /** Accepts fractional lines (interpolated inside tall blocks). */
  scrollToLine(line: number): void;
  getTopLine(): number;
  onScroll(cb: (topLine: number) => void): () => void;
  setOptions(options: RenderOptions): void;
  destroy(): void;
  /** Additive (Track D): render a pending `update()` synchronously. */
  flush(): void;
}

interface Block {
  key: string;
  nodes: Node[];
  mounted: MountedComponent[];
  startLine: number;
  lastDir: TextDirection;
}

interface Anchor {
  line: number;
  end: number;
  top: number;
  bottom: number;
}

const schedule: (cb: () => void) => () => void =
  typeof requestAnimationFrame === "function"
    ? (cb) => {
        const id = requestAnimationFrame(cb);
        return () => cancelAnimationFrame(id);
      }
    : (cb) => {
        const id = setTimeout(cb, 16);
        return () => clearTimeout(id);
      };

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
  let globalSig: string | null = null;
  let rendered: string | null = null;
  let pending: string | null = null;
  let cancel: (() => void) | null = null;
  let programmaticTop: number | null = null;
  let programmaticAt = 0;
  const scrollListeners = new Set<(line: number) => void>();
  let cancelScroll: (() => void) | null = null;

  function applyContentAttrs() {
    content.setAttribute("dir", ctx.dir);
    if (ctx.lang) content.setAttribute("lang", ctx.lang);
    else content.removeAttribute("lang");
    dom.setAttribute("aria-label", ctx.messages["preview.label"] ?? "Preview");
  }
  applyContentAttrs();

  function renderBlock(tree: Root, fallback: TextDirection, key: string, startLine: number): Block {
    const { tree: hast, state, lastDir } = buildHast(tree, ctx, "dom", fallback);
    const frag = hastToFragment(hast, doc);
    const mounted = hydrate(frag, state, doc);
    return { key, nodes: [...frag.childNodes], mounted, startLine, lastDir };
  }

  function clearBlocks() {
    for (const b of blocks) destroyMounted(b.mounted);
    blocks = [];
  }

  function render(source: string) {
    rendered = source;
    const scrollTop = dom.scrollTop;
    const tree = parseInput(source, ctx);
    const children = tree.children;
    const positioned = children.every((c) => c.position?.start.offset != null && c.position.end.offset != null);
    const next: Block[] = [];

    if (!positioned || hasGlobalRefs(tree, ctx.rawHtml)) {
      clearBlocks();
      globalSig = null;
      next.push(renderBlock(tree, ctx.dir, "", 1));
    } else {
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
      let fallback: TextDirection = ctx.dir;
      for (const child of children) {
        if (child.type === "definition" || child.type === ("yaml" as RootContent["type"])) continue;
        const start = child.position!.start;
        const key = `${fallback}\u0000${source.slice(start.offset, child.position!.end.offset)}`;
        const reused = pool.get(key)?.shift();
        let block: Block;
        if (reused) {
          shiftLines(reused.nodes, start.line - reused.startLine);
          reused.startLine = start.line;
          block = reused;
        } else {
          block = renderBlock({ type: "root", children: [child, ...defs] }, fallback, key, start.line);
        }
        fallback = block.lastDir;
        next.push(block);
      }
      for (const list of pool.values()) for (const b of list) destroyMounted(b.mounted);
    }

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

  function flush() {
    cancel?.();
    cancel = null;
    if (pending == null) return;
    const src = pending;
    pending = null;
    if (src !== rendered) render(src);
  }

  function anchors(): Anchor[] {
    const base = dom.scrollTop - dom.getBoundingClientRect().top;
    const out: Anchor[] = [];
    for (const el of content.querySelectorAll<HTMLElement>("[data-source-line]")) {
      const r = el.getBoundingClientRect();
      if (r.height === 0 && r.width === 0) continue;
      const line = Number(el.getAttribute("data-source-line"));
      const end = Number(el.getAttribute("data-source-end-line") ?? line);
      out.push({ line, end: Math.max(line, end), top: r.top + base, bottom: r.top + base + r.height });
    }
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

  const onDomScroll = () => {
    if (programmaticTop != null) {
      const recent = Date.now() - programmaticAt < 250;
      if (recent && Math.abs(dom.scrollTop - programmaticTop) < 2) {
        programmaticTop = null;
        return;
      }
      programmaticTop = null;
    }
    if (!scrollListeners.size || cancelScroll) return;
    cancelScroll = schedule(() => {
      cancelScroll = null;
      const line = yToLine(dom.scrollTop);
      for (const cb of scrollListeners) cb(line);
    });
  };
  dom.addEventListener("scroll", onDomScroll, { passive: true });

  return {
    dom,
    update(source) {
      pending = source;
      if (!cancel) {
        cancel = schedule(() => {
          cancel = null;
          flush();
        });
      }
    },
    flush,
    scrollToLine(line) {
      flush();
      const y = Math.max(0, Math.round(lineToY(line)));
      if (Math.abs(dom.scrollTop - y) < 1) return;
      programmaticTop = y;
      programmaticAt = Date.now();
      dom.scrollTop = y;
    },
    getTopLine() {
      return yToLine(dom.scrollTop);
    },
    onScroll(cb) {
      scrollListeners.add(cb);
      return () => scrollListeners.delete(cb);
    },
    setOptions(next) {
      opts = { ...opts, ...next };
      ctx = resolveRenderContext(opts);
      applyContentAttrs();
      clearBlocks();
      globalSig = null;
      const src = pending ?? rendered;
      rendered = null;
      content.replaceChildren();
      if (src != null) {
        pending = src;
        flush();
      }
    },
    destroy() {
      cancel?.();
      cancelScroll?.();
      cancel = cancelScroll = null;
      dom.removeEventListener("scroll", onDomScroll);
      clearBlocks();
      scrollListeners.clear();
      dom.remove();
    },
  };
}
