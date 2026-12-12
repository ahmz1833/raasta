/**
 * Block direction plugin.
 *
 * Effective direction of a directional node (textblocks, quotes, callouts,
 * lists, list items, tables, cells):
 *   1. a leading directional mark, then the legacy explicit `attrs.dir`;
 *   2. else the shared RTL threshold for prose letters. Inline islands and URL labels are isolated; blocks with
 *      only LTR islands resolve LTR. Containers use the first resolved child;
 *   3. else the effective direction of the previous directional sibling, so an
 *      empty line typed after Persian text stays RTL. Code/math/raw/hr blocks
 *      are transparent and never break this chain;
 *   4. else the parent's effective direction (top level: `options.dir`).
 *
 * Tables use the first row with prose, so columns follow the header language and
 * never flip because one body cell changes. Each cell then resolves its own
 * direction with rule (1)/(2) and falls back to the table direction (no
 * sibling inheritance between cells), which keeps LTR snippets in an RTL table
 * readable without reordering columns.
 */
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { countStrongDirections, detectMajorityDirection, leadingDirMarkSpan, type DirectionCounts, type TextDirection } from "@raasta/core";
import { urlLinkRanges } from "../url-text.js";
import type { WysiwygPluginContext } from "./contract.js";
import { changedRanges, intersects, uxRefreshKey } from "./util.js";
export { isUrlLinkText } from "../url-text.js";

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

const LTR_INLINE_ISLANDS = new Set(["math_inline", "raw_inline", "component_inline"]);

type DecoSpec = [from: number, to: number, dir: TextDirection];
type InlineRange = [from: number, to: number];

interface Computed {
  dir: TextDirection;
  decos: DecoSpec[];
  inlines: InlineRange[];
}

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_OR_NUM_RE = /[A-Za-z\u00C0-\u02B8\u0370-\u052F0-9\u0660-\u0669\u06F0-\u06F9]/;
const GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

const strongCache = new WeakMap<PMNode, TextDirection | null>();
const computeCache = new WeakMap<PMNode, Partial<Record<TextDirection, Computed>>>();

function explicitDir(node: PMNode): TextDirection | null {
  const d = node.attrs.dir;
  return d === "rtl" || d === "ltr" ? d : null;
}

function participates(node: PMNode): boolean {
  return DIRECTIONAL.has(node.type.name) || TRANSPARENT_CONTAINERS.has(node.type.name);
}

/** The complete leading control run, including text split by formatting marks. */
export function leadingBlockDirMark(node: PMNode): { dir: TextDirection; len: number } | null {
  if (!node.isTextblock) return null;
  let len = 0;
  let dir: TextDirection | null = null;
  for (const child of node.children) {
    if (!child.isText) break;
    const span = leadingDirMarkSpan(child.text!);
    if (!span) break;
    dir ??= span.dir;
    len += span.to;
    if (span.to < child.nodeSize) break;
  }
  return dir ? { dir, len } : null;
}

export function blockDirOverride(node: PMNode): TextDirection | null {
  return leadingBlockDirMark(node)?.dir ?? explicitDir(node);
}

/** Count prose across mark boundaries, ignoring direction controls and isolated content. */
function collectProse(node: PMNode, counts: DirectionCounts): boolean {
  const urls = urlLinkRanges(node.content);
  let urlIndex = 0;
  let hasIsland = false;
  node.forEach((child, offset) => {
    if (urls[urlIndex]?.[1] === offset) urlIndex++;
    const url = urls[urlIndex];
    if ((url && offset >= url[0]) || LTR_INLINE_ISLANDS.has(child.type.name) || child.marks.some((m) => m.type.spec.code)) {
      hasIsland = true;
    } else if (child.isText) {
      countStrongDirections(child.text!, 0, child.nodeSize, counts);
    }
  });
  return hasIsland;
}

export function naturalBlockDirection(node: PMNode): TextDirection | null {
  const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
  const hasIsland = collectProse(node, counts);
  return detectMajorityDirection(counts) ?? (hasIsland ? "ltr" : null);
}

function tableDirection(table: PMNode): TextDirection | null {
  for (const row of table.children) {
    const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
    for (const cell of row.children) collectProse(cell, counts);
    const dir = detectMajorityDirection(counts);
    if (dir) return dir;
  }
  return null;
}

/** Explicit or content-derived direction of a node, or null when it has no strong text. */
export function ownDirection(node: PMNode): TextDirection | null {
  const cached = strongCache.get(node);
  if (cached !== undefined) return cached;
  let result = blockDirOverride(node);
  if (!result) {
    if (node.type.name === "table") {
      result = tableDirection(node);
    } else if (node.isTextblock) {
      result = naturalBlockDirection(node);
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
  const inlines: InlineRange[] = [];
  if (DIRECTIONAL.has(node.type.name)) decos.push([0, node.nodeSize, dir]);
  if (node.isTextblock) {
    for (const [from, to] of urlLinkRanges(node.content)) inlines.push([from + 1, to + 1]);
  } else if (!node.isLeaf) {
    const resetEach = NO_SIBLING_INHERIT.has(node.type.name);
    // Rows are not directional: cells fall back to the table's direction.
    const childBase = node.type.name === "table_row" ? inherited : dir;
    let prev = childBase;
    node.forEach((child, offset) => {
      if (!participates(child)) return;
      const r = compute(child, resetEach ? childBase : prev);
      for (const [f, t, d] of r.decos) decos.push([f + offset + 1, t + offset + 1, d]);
      for (const [f, t] of r.inlines) inlines.push([f + offset + 1, t + offset + 1]);
      if (!resetEach) prev = r.dir;
    });
  }
  const result: Computed = { dir, decos, inlines };
  if (!entry) computeCache.set(node, (entry = {}));
  entry[inherited] = result;
  return result;
}

function makeDecos(r: Computed, offset: number): Decoration[] {
  const out: Decoration[] = r.decos.map(([f, t, d]) =>
    Decoration.node(f + offset, t + offset, { dir: d }, { rstDir: d }),
  );
  for (const [f, t] of r.inlines) {
    out.push(
      Decoration.inline(
        f + offset,
        t + offset,
        { dir: "ltr", class: "rst-ltr-isolate" },
        { rstUrlLtr: true, inclusiveStart: false, inclusiveEnd: false },
      ),
    );
  }
  return out;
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
    decos.push(...makeDecos(r, offset));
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
      add.push(...makeDecos(r, offset));
    }
    entries.set(child, ctxDir);
    ctxDir = r.dir;
  });
  if (remove.length) decos = decos.remove(remove);
  if (add.length) decos = decos.add(doc, add);
  return { decos, entries, base: prev.base };
}

function hasOppositeDirection(textblock: PMNode, dir: TextDirection): boolean {
  if (dir === "rtl") {
    if (LTR_OR_NUM_RE.test(textblock.textContent)) return true;
    let hasLtrInline = false;
    textblock.forEach((child) => {
      if (hasLtrInline) return;
      if (child.isText && child.marks.some((m) => m.type.spec.code || m.type.name === "link")) hasLtrInline = true;
    });
    return hasLtrInline;
  }
  return RTL_CHAR_RE.test(textblock.textContent);
}

function nextGraphemeLength(text: string): number {
  if (!text) return 0;
  if (GRAPHEME_SEGMENTER) {
    for (const seg of GRAPHEME_SEGMENTER.segment(text.slice(0, 64))) return seg.segment.length;
  }
  const cp = text.codePointAt(0);
  return cp != null && cp > 0xffff ? 2 : 1;
}

function prevGraphemeLength(text: string): number {
  if (!text) return 0;
  if (GRAPHEME_SEGMENTER) {
    let start = Math.max(0, text.length - 64);
    if (start > 0 && text.charCodeAt(start) >= 0xdc00 && text.charCodeAt(start) <= 0xdfff) start++;
    let lastLen = 1;
    for (const seg of GRAPHEME_SEGMENTER.segment(text.slice(start))) lastLen = seg.segment.length;
    return lastLen;
  }
  const last = text.charCodeAt(text.length - 1);
  if (text.length >= 2 && last >= 0xdc00 && last <= 0xdfff) {
    const prev = text.charCodeAt(text.length - 2);
    if (prev >= 0xd800 && prev <= 0xdbff) return 2;
  }
  return 1;
}

/**
 * Logical horizontal caret step inside mixed-BiDi textblocks.
 * Firefox's visual caret motion skips one logical offset at every
 * opposite-direction run boundary (inline code, Latin words, digits), so
 * stepping logically by grapheme cluster keeps every offset reachable without
 * regressing Chromium.
 */
export function moveLogicalHorizontal(
  state: EditorState,
  key: "ArrowLeft" | "ArrowRight",
  base: TextDirection,
): Transaction | null {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.$cursor) return null;
  const $cursor = sel.$cursor;
  const parent = $cursor.parent;
  if (!parent.isTextblock || parent.type.spec.code) return null;
  const dir = directionAt(state, $cursor.pos, base);
  if (!hasOppositeDirection(parent, dir)) return null;
  const delta: -1 | 1 = (key === "ArrowLeft") === (dir === "rtl") ? 1 : -1;
  if (delta < 0 && $cursor.parentOffset === 0) return null;
  if (delta > 0 && $cursor.parentOffset >= parent.content.size) return null;
  const adjacent = delta > 0 ? $cursor.nodeAfter : $cursor.nodeBefore;
  if (!adjacent || !adjacent.isText || !adjacent.text) return null;
  const step = delta > 0 ? nextGraphemeLength(adjacent.text) : prevGraphemeLength(adjacent.text);
  if (!step) return null;
  return state.tr.setSelection(TextSelection.create(state.doc, $cursor.pos + delta * step)).scrollIntoView();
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
      handleKeyDown(view, event) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return false;
        if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || view.composing) {
          return false;
        }
        const tr = moveLogicalHorizontal(view.state, event.key, ctx.getOptions().dir);
        if (!tr) return false;
        view.dispatch(tr);
        return true;
      },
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
export function computeDirections(
  doc: PMNode,
  base: TextDirection,
): Array<{ pos: number; type: string; dir: TextDirection }> {
  const out: Array<{ pos: number; type: string; dir: TextDirection }> = [];
  const state = build(doc, base);
  for (const d of state.decos.find()) {
    const dir = (d.spec as { rstDir?: TextDirection }).rstDir;
    if (!dir) continue;
    const node = doc.nodeAt(d.from);
    out.push({ pos: d.from, type: node?.type.name ?? "?", dir });
  }
  return out.sort((a, b) => a.pos - b.pos);
}
