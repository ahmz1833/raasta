/**
 * Block direction plugin.
 *
 * Effective direction of a directional node (textblocks, quotes, callouts,
 * lists, list items, tables, cells):
 *   1. explicit `attrs.dir` when not `auto`;
 *   2. else the first strong character of its own text. Inline code, inline
 *      math, raw inline islands, inline components and images are skipped;
 *      link *text* counts (URLs live in attrs and never count). Containers use
 *      the first descendant that yields (1) or (2);
 *   3. else the effective direction of the previous directional sibling, so an
 *      empty line typed after Persian text stays RTL. Code/math/raw/hr blocks
 *      are transparent and never break this chain;
 *   4. else the parent's effective direction (top level: `options.dir`).
 *
 * Tables: the table's direction follows rule (1)–(4) where (2) scans cells in
 * order, header row first, so columns are ordered by the header language and
 * never flip because one body cell changes. Each cell then resolves its own
 * direction with rule (1)/(2) and falls back to the table direction (no
 * sibling inheritance between cells), which keeps LTR snippets in an RTL table
 * readable without reordering columns.
 */
import { Plugin, PluginKey, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { detectDirection, type BlockDirection, type TextDirection } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { changedRanges, intersects, uxRefreshKey } from "./util.js";

/** Nodes that receive a `dir` decoration. */
const DIRECTIONAL = new Set([
  "paragraph",
  "heading",
  "blockquote",
  "callout",
  "bullet_list",
  "ordered_list",
  "list_item",
  "table",
  "table_cell",
  "table_header",
]);

/** Containers walked for descendants but not decorated themselves (node views own their DOM). */
const TRANSPARENT_CONTAINERS = new Set(["component_block", "table_row"]);

/** Cells do not inherit from neighbouring cells; rows do not inherit from rows. */
const NO_SIBLING_INHERIT = new Set(["table", "table_row"]);

/** Inline nodes whose content is LTR-isolated and must not decide paragraph direction. */
const SKIPPED_INLINE = new Set(["math_inline", "raw_inline", "component_inline", "image", "hard_break"]);

type DecoSpec = [from: number, to: number, dir: TextDirection];

interface Computed {
  dir: TextDirection;
  decos: DecoSpec[];
}

const strongCache = new WeakMap<PMNode, TextDirection | null>();
const computeCache = new WeakMap<PMNode, Partial<Record<TextDirection, Computed>>>();

function explicitDir(node: PMNode): TextDirection | null {
  const d = node.attrs.dir as BlockDirection | undefined;
  return d === "rtl" || d === "ltr" ? d : null;
}

function participates(node: PMNode): boolean {
  return DIRECTIONAL.has(node.type.name) || TRANSPARENT_CONTAINERS.has(node.type.name);
}

/** Explicit or content-derived direction of a node, or null when it has no strong text. */
export function ownDirection(node: PMNode): TextDirection | null {
  const cached = strongCache.get(node);
  if (cached !== undefined) return cached;
  let result = explicitDir(node);
  if (!result) {
    if (node.isTextblock) {
      node.forEach((child) => {
        if (result || !child.isText || SKIPPED_INLINE.has(child.type.name)) return;
        if (child.marks.some((m) => m.type.spec.code)) return;
        result = detectDirection(child.text ?? "");
      });
    } else if (!node.isLeaf && participates(node)) {
      node.forEach((child) => {
        if (!result && participates(child)) result = ownDirection(child);
      });
    }
  }
  strongCache.set(node, result);
  return result;
}

function compute(node: PMNode, inherited: TextDirection): Computed {
  let entry = computeCache.get(node);
  const hit = entry?.[inherited];
  if (hit) return hit;
  const dir = ownDirection(node) ?? inherited;
  const decos: DecoSpec[] = [];
  if (DIRECTIONAL.has(node.type.name)) decos.push([0, node.nodeSize, dir]);
  if (!node.isTextblock && !node.isLeaf) {
    const resetEach = NO_SIBLING_INHERIT.has(node.type.name);
    // Rows are not directional: cells fall back to the table's direction.
    const childBase = node.type.name === "table_row" ? inherited : dir;
    let prev = childBase;
    node.forEach((child, offset) => {
      if (!participates(child)) return;
      const r = compute(child, resetEach ? childBase : prev);
      for (const [f, t, d] of r.decos) decos.push([f + offset + 1, t + offset + 1, d]);
      if (!resetEach) prev = r.dir;
    });
  }
  const result: Computed = { dir, decos };
  if (!entry) computeCache.set(node, (entry = {}));
  entry[inherited] = result;
  return result;
}

function makeDecos(specs: DecoSpec[], offset: number): Decoration[] {
  return specs.map(([f, t, d]) => Decoration.node(f + offset, t + offset, { dir: d }, { rstDir: d }));
}

interface BidiState {
  decos: DecorationSet;
  /** Incoming direction each top-level node was computed with. */
  entries: Map<PMNode, TextDirection>;
  base: TextDirection;
}

export const bidiKey = new PluginKey<BidiState>("rst-bidi");

function build(doc: PMNode, base: TextDirection): BidiState {
  const decos: Decoration[] = [];
  const entries = new Map<PMNode, TextDirection>();
  let ctxDir = base;
  doc.forEach((child, offset) => {
    if (!participates(child)) return;
    const r = compute(child, ctxDir);
    entries.set(child, ctxDir);
    decos.push(...makeDecos(r.decos, offset));
    ctxDir = r.dir;
  });
  return { decos: DecorationSet.create(doc, decos), entries, base };
}

function update(prev: BidiState, tr: Transaction): BidiState {
  const doc = tr.doc;
  const ranges = changedRanges(tr);
  let decos = prev.decos.map(tr.mapping, doc);
  const entries = new Map<PMNode, TextDirection>();
  const remove: Decoration[] = [];
  const add: Decoration[] = [];
  let ctxDir = prev.base;
  doc.forEach((child, offset) => {
    if (!participates(child)) return;
    const end = offset + child.nodeSize;
    const r = compute(child, ctxDir);
    if (prev.entries.get(child) !== ctxDir || intersects(ranges, offset, end)) {
      for (const d of decos.find(offset, end)) if (d.from < end && d.to > offset) remove.push(d);
      add.push(...makeDecos(r.decos, offset));
    }
    entries.set(child, ctxDir);
    ctxDir = r.dir;
  });
  if (remove.length) decos = decos.remove(remove);
  if (add.length) decos = decos.add(doc, add);
  return { decos, entries, base: prev.base };
}

export function createBidiPlugin(ctx: WysiwygPluginContext): Plugin<BidiState> {
  return new Plugin<BidiState>({
    key: bidiKey,
    state: {
      init: (_config, state) => build(state.doc, ctx.getOptions().dir),
      apply(tr, prev) {
        const base = ctx.getOptions().dir;
        if (base !== prev.base || tr.getMeta(uxRefreshKey)) {
          return base !== prev.base || tr.docChanged ? build(tr.doc, base) : prev;
        }
        return tr.docChanged ? update(prev, tr) : prev;
      },
    },
    props: {
      decorations: (state) => bidiKey.getState(state)?.decos ?? null,
    },
  });
}

/**
 * Effective direction of the innermost directional node around `pos`.
 * Independent of the plugin state so commands and tests can use it directly.
 */
export function directionAt(state: EditorState, pos: number, base: TextDirection): TextDirection {
  const doc = state.doc;
  const $pos = doc.resolve(pos);
  if ($pos.depth === 0) return base;
  const topIndex = $pos.index(0);
  let ctxDir = base;
  let topOffset = 0;
  for (let i = 0; i < topIndex; i++) {
    const child = doc.child(i);
    if (participates(child)) ctxDir = compute(child, ctxDir).dir;
    topOffset += child.nodeSize;
  }
  const top = doc.child(topIndex);
  if (!participates(top)) return top.type.spec.code ? "ltr" : ctxDir;
  const r = compute(top, ctxDir);
  let best: DecoSpec | null = null;
  for (const spec of r.decos) {
    const from = spec[0] + topOffset;
    const to = spec[1] + topOffset;
    if (from <= pos && to >= pos && (!best || to - from <= best[1] - best[0])) best = spec;
  }
  if ($pos.parent.type.spec.code) return "ltr";
  return best ? best[2] : r.dir;
}

/** Test hook: per-position computed directions in document order. */
export function computeDirections(doc: PMNode, base: TextDirection): Array<{ pos: number; type: string; dir: TextDirection }> {
  const out: Array<{ pos: number; type: string; dir: TextDirection }> = [];
  const state = build(doc, base);
  for (const d of state.decos.find()) {
    const node = doc.nodeAt(d.from);
    out.push({ pos: d.from, type: node?.type.name ?? "?", dir: (d.spec as { rstDir: TextDirection }).rstDir });
  }
  return out.sort((a, b) => a.pos - b.pos);
}
