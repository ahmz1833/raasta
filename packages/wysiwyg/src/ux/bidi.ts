/**
 * Block direction & visual BiDi caret plugin.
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
 *
 * Horizontal arrow keys inside mixed-BiDi textblocks step visually left/right
 * across resolved UAX #9 runs with two stops and a directional flag overlay at
 * every opposite-direction seam, matching Source mode. The paragraph's own edges are
 * stops too, so Home/End and block-to-block motion never land inside an embedded run.
 */
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { Mark, Node as PMNode, ResolvedPos } from "prosemirror-model";
import {
  buildVisualCaretStops,
  caretStopAt,
  countStrongDirections,
  detectMajorityDirection,
  findAttachedSymbols,
  leadingDirMarkSpan,
  paragraphEdgeStop,
  resolveBidiRuns,
  stepVisualRowCaret,
  stepVisualWord,
  stepWordOffset,
  type AttachedSymbols,
  type BidiIsolate,
  type BidiRun,
  type CaretBoundaryFlag,
  type DirectionCounts,
  type ParagraphEdge,
  type TextDirection,
  type VisualCaretStop,
} from "@raasta/core";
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

const IS_MAC = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);

const CARET_ASSOC_META = "rst-bidi-caret-assoc";

type DecoSpec = [from: number, to: number, dir: TextDirection];
type InlineRange = [from: number, to: number, attached?: TextDirection];

interface Computed {
  dir: TextDirection;
  decos: DecoSpec[];
  inlines: InlineRange[];
}

export interface CaretAffinity {
  pos: number;
  assoc: -1 | 1;
  flag: CaretBoundaryFlag | null;
  runDir: TextDirection;
  level: number;
}

interface SegmentInfo {
  /** Start offset inside `textblock.content` (0-based). */
  start: number;
  /** End offset inside `textblock.content` (0-based). */
  end: number;
  /** Segment text with `\uFFFC` placeholders for 1-size inline atoms. */
  text: string;
  /** True when the segment has more than one visual BiDi run. */
  mixed: boolean;
  runs: BidiRun[];
  /** Visual stops ordered left-to-right. */
  stops: VisualCaretStop[];
}

interface CaretAssocMeta {
  assoc: -1 | 1;
  level?: number;
}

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
    if (
      (url && offset >= url[0]) ||
      LTR_INLINE_ISLANDS.has(child.type.name) ||
      child.marks.some((m) => m.type.spec.code)
    ) {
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

/** `findAttachedSymbols` for a textblock. Code, atoms and links are separate runs, so nothing attaches across them. */
function attachedSymbols(textblock: PMNode, dir: TextDirection): AttachedSymbols[] {
  const urls = urlLinkRanges(textblock.content);
  const out: AttachedSymbols[] = [];
  let text = "";
  let link = "";
  let linkMark: Mark | undefined;
  const closeLink = () => {
    const from = text.length - link.length;
    if (link && !urls.some(([start]) => start === from))
      for (const r of findAttachedSymbols(link, dir)) out.push({ ...r, from: from + r.from, to: from + r.to });
    link = "";
  };
  textblock.forEach((child) => {
    const masked = "\uFFFC".repeat(child.nodeSize);
    const own = child.isText && !child.marks.some((m) => m.type.spec.code) ? child.text! : masked;
    const mark = child.marks.find((m) => m.type.name === "link");
    if (!mark || mark !== linkMark) closeLink();
    linkMark = mark;
    if (mark) link += own;
    text += child.type.name === "hard_break" ? "\n" : mark ? masked : own;
  });
  closeLink();
  out.push(...findAttachedSymbols(text, dir));
  return out;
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
    for (const r of attachedSymbols(node, dir)) inlines.push([r.from + 1, r.to + 1, r.dir]);
  } else if (!node.isLeaf) {
    const resetEach = NO_SIBLING_INHERIT.has(node.type.name);
    // Rows are not directional: cells fall back to the table's direction.
    const childBase = node.type.name === "table_row" ? inherited : dir;
    let prev = childBase;
    node.forEach((child, offset) => {
      if (!participates(child)) return;
      const r = compute(child, resetEach ? childBase : prev);
      for (const [f, t, d] of r.decos) decos.push([f + offset + 1, t + offset + 1, d]);
      for (const [f, t, d] of r.inlines) inlines.push([f + offset + 1, t + offset + 1, d]);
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
    Decoration.node(f + offset, t + offset, { dir: d, "data-rst-dir": d }, { rstDir: d }),
  );
  for (const [f, t, attached] of r.inlines) {
    out.push(
      Decoration.inline(
        f + offset,
        t + offset,
        attached ? { class: `rst-attached-${attached}` } : { dir: "ltr", class: "rst-ltr-isolate" },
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
  caret: CaretAffinity | null;
}

export const bidiKey = new PluginKey<BidiState>("rst-bidi");

/**
 * Split a textblock on `hard_break` nodes and resolve UAX #9 visual runs + stops
 * for the segment containing `parentOffset`.
 */
function textblockSegments(textblock: PMNode, dir: TextDirection): SegmentInfo[] {
  const urls = urlLinkRanges(textblock.content);
  const attached = attachedSymbols(textblock, dir);
  const rawSegments: Array<{ start: number; end: number; text: string; isolates: BidiIsolate[] }> = [];

  let segStart = 0;
  let segText = "";
  let segIsolates: BidiIsolate[] = [];

  const flush = (end: number) => {
    for (const [uf, ut] of urls) {
      if (ut <= segStart || uf >= end) continue;
      segIsolates.push({
        from: Math.max(uf, segStart) - segStart,
        to: Math.min(ut, end) - segStart,
        dir: "ltr",
      });
    }
    rawSegments.push({ start: segStart, end, text: segText, isolates: segIsolates });
  };

  let offset = 0;
  let linkStart = -1;
  let linkHref = "";
  const closeLink = (end: number) => {
    if (linkStart >= 0 && end > linkStart) {
      const coveredByUrl = urls.some(([uf, ut]) => uf <= linkStart && ut >= end);
      if (!coveredByUrl) {
        segIsolates.push({ from: linkStart - segStart, to: end - segStart, dir });
      }
    }
    linkStart = -1;
    linkHref = "";
  };

  textblock.forEach((child, childOffset) => {
    offset = childOffset;
    if (child.type.name === "hard_break") {
      closeLink(childOffset);
      flush(childOffset);
      segStart = childOffset + child.nodeSize;
      segText = "";
      segIsolates = [];
      return;
    }

    const linkMark = child.marks.find((m) => m.type.name === "link");
    const href = linkMark ? String(linkMark.attrs.href ?? "") : "";
    if (linkMark) {
      if (linkStart < 0 || href !== linkHref) {
        closeLink(childOffset);
        linkStart = childOffset;
        linkHref = href;
      }
    } else if (linkStart >= 0) {
      closeLink(childOffset);
    }

    const relFrom = childOffset - segStart;
    if (child.isText) {
      segText += child.text!;
      if (child.marks.some((m) => m.type.spec.code)) {
        segIsolates.push({ from: relFrom, to: relFrom + child.nodeSize, dir: "ltr" });
      }
    } else {
      // Inline atoms (math_inline, raw_inline, component_inline, image) occupy nodeSize=1 and isolate as LTR.
      segText += "\uFFFC".repeat(child.nodeSize);
      segIsolates.push({ from: relFrom, to: relFrom + child.nodeSize, dir: "ltr" });
    }
  });
  const totalSize = textblock.content.size;
  closeLink(totalSize);
  flush(totalSize);
  void offset;

  return rawSegments.map((seg) => {
    const runs = resolveBidiRuns(
      seg.text,
      dir,
      seg.isolates,
      attached.map((r) => ({ ...r, from: r.from - seg.start, to: r.to - seg.start })),
    );
    const stops = buildVisualCaretStops(seg.text, runs, dir);
    const hasSeam = stops.some((s) => s.boundaryFlag !== null);
    const hasOppositeRun = runs.some((r) => r.dir !== dir);
    return {
      start: seg.start,
      end: seg.end,
      text: seg.text,
      mixed: runs.length > 1 || hasSeam || hasOppositeRun,
      runs,
      stops,
    };
  });
}

function segmentAtOffset(segments: SegmentInfo[], parentOffset: number): { seg: SegmentInfo; index: number } {
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]!;
    if (parentOffset >= s.start && parentOffset <= s.end) return { seg: s, index: i };
  }
  return { seg: segments[segments.length - 1]!, index: segments.length - 1 };
}

function resolveCaretAffinity(
  state: EditorState,
  base: TextDirection,
  preferredAssoc: -1 | 0 | 1,
  preferredLevel?: number | null,
  preferredDir?: TextDirection | null,
): CaretAffinity | null {
  const sel = state.selection;
  if (!(sel instanceof TextSelection)) return null;
  // A range keeps its head's affinity too, so extending it resumes from the right stop.
  const { $head } = sel;
  const parent = $head.parent;
  if (!parent.isTextblock || parent.type.spec.code) return null;
  const dir = directionAt(state, $head.pos, base);
  const segments = textblockSegments(parent, dir);
  const { seg } = segmentAtOffset(segments, $head.parentOffset);
  const rel = $head.parentOffset - seg.start;
  const stop = caretStopAt(seg.stops, rel, preferredAssoc, preferredLevel, preferredDir);
  if (!stop) return null;
  return {
    pos: $head.pos,
    assoc: stop.assoc,
    flag: sel.empty ? stop.boundaryFlag : null,
    runDir: stop.dir,
    level: stop.level,
  };
}

function inferPreferredAssoc(
  tr: Transaction,
  prev: CaretAffinity | null,
  newState: EditorState,
): { assoc: -1 | 0 | 1; level?: number; dir?: TextDirection } {
  const meta = tr.getMeta(CARET_ASSOC_META) as CaretAssocMeta | undefined;
  if (meta) return { assoc: meta.assoc, level: meta.level };

  const sel = newState.selection;
  if (!(sel instanceof TextSelection)) return { assoc: 0 };
  const $c = sel.$head;

  if (tr.docChanged) {
    // Insertion attaches to the newly typed character (-1). Deletion prefers the run direction
    // the caret was editing so deleting the first char of an embedded run never jumps across it.
    let lastReplace: ReplaceStep | null = null;
    for (let i = tr.steps.length - 1; i >= 0; i--) {
      const step = tr.steps[i];
      if (step instanceof ReplaceStep) {
        lastReplace = step;
        break;
      }
    }
    if (lastReplace) {
      if (lastReplace.slice.size > 0) return { assoc: -1 };
      if (prev?.runDir) return { assoc: 0, dir: prev.runDir };
      const prevPos = prev?.pos;
      if (prevPos != null && lastReplace.from === prevPos) return { assoc: 1 };
      return { assoc: -1 };
    }
    return { assoc: -1 };
  }

  if (tr.selectionSet) {
    if (prev && prev.pos === $c.pos) return { assoc: prev.assoc, level: prev.level };
    if ($c.parentOffset === 0 || $c.parentOffset === $c.parent.content.size) return { assoc: 0 };
    return { assoc: -1 };
  }

  return prev && prev.pos === $c.pos ? { assoc: prev.assoc, level: prev.level } : { assoc: 0 };
}

function build(state: EditorState, base: TextDirection): BidiState {
  const doc = state.doc;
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
  const caret = resolveCaretAffinity(state, base, 0);
  return { decos: DecorationSet.create(doc, decos), entries, base, caret };
}

function updateDecos(prev: BidiState, tr: Transaction): { decos: DecorationSet; entries: Map<PMNode, TextDirection> } {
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
  return { decos, entries };
}

interface CaretContext {
  dir: TextDirection;
  blockStart: number;
  segments: SegmentInfo[];
  seg: SegmentInfo;
  index: number;
  /** Stop the caret (or selection head) currently occupies. */
  stop: VisualCaretStop;
  mixed: boolean;
}

function caretContext(state: EditorState, base: TextDirection): CaretContext | null {
  const sel = state.selection;
  if (!(sel instanceof TextSelection)) return null;
  const { $head } = sel;
  if (!$head.parent.isTextblock || $head.parent.type.spec.code) return null;
  const dir = directionAt(state, $head.pos, base);
  const segments = textblockSegments($head.parent, dir);
  const { seg, index } = segmentAtOffset(segments, $head.parentOffset);
  const prev = bidiKey.getState(state)?.caret;
  const known = prev && prev.pos === $head.pos ? prev : null;
  const stop = caretStopAt(seg.stops, $head.parentOffset - seg.start, known?.assoc ?? 0, known?.level);
  if (!stop) return null;
  return {
    dir,
    blockStart: $head.start(),
    segments,
    seg,
    index,
    stop,
    mixed: segments.some((s) => s.mixed),
  };
}

/** Typing continues the run a seam stop is attached to; a paragraph edge is attached to none. */
function setMarksForStop(tr: Transaction, $pos: ResolvedPos, stop: VisualCaretStop): Transaction {
  if (stop.boundaryFlag === null) return tr;
  const before = $pos.nodeBefore;
  const after = $pos.nodeAfter;
  if (stop.edge) {
    const inner = stop.edge === "start" ? after : before;
    return inner?.isText && inner.marks.length ? tr.setStoredMarks([]) : tr;
  }
  const attached = stop.assoc === -1 ? before : after;
  const other = stop.assoc === -1 ? after : before;
  if (attached?.isText && (!other?.isText || !sameMarks(attached.marks, other.marks))) {
    return tr.setStoredMarks(attached.marks);
  }
  return tr;
}

function moveToStop(state: EditorState, segStart: number, stop: VisualCaretStop, extend: boolean): Transaction {
  const pos = segStart + stop.offset;
  const tr = state.tr
    .setSelection(TextSelection.create(state.doc, extend ? state.selection.anchor : pos, pos))
    .setMeta(CARET_ASSOC_META, { assoc: stop.assoc, level: stop.level } satisfies CaretAssocMeta)
    .scrollIntoView();
  return extend ? tr : setMarksForStop(tr, state.doc.resolve(pos), stop);
}

/** Stop at the logical start/end of a segment, on the paragraph's side of any embedded run. */
function moveToSegmentEdge(
  state: EditorState,
  ctx: Pick<CaretContext, "blockStart" | "dir">,
  seg: SegmentInfo,
  edge: ParagraphEdge,
  extend: boolean,
): Transaction {
  return moveToStop(state, ctx.blockStart + seg.start, paragraphEdgeStop(seg.stops, ctx.dir, edge), extend);
}

/**
 * Leave the textblock forward/backward in reading order. Native motion is visual, so from the
 * logical edge of a mixed paragraph it would re-enter the embedded run instead of leaving.
 */
function crossTextblock(
  state: EditorState,
  base: TextDirection,
  dir: TextDirection,
  forward: boolean,
  { extend, repeat }: { extend: boolean; repeat: boolean },
): Transaction | "blocked" | null {
  const { $head } = state.selection;
  const found = Selection.findFrom(
    state.doc.resolve(forward ? $head.after() : $head.before()),
    forward ? 1 : -1,
    extend,
  );
  if (!found) return null;
  if (!(found instanceof TextSelection)) return state.tr.setSelection(found).scrollIntoView();
  const target = found.$head;
  const targetDir = directionAt(state, target.pos, base);
  // The same key means "forward" in one direction and "back" in the other, so a held key would
  // alternate between the two blocks forever. Only a fresh press goes back across the change.
  if (!forward && repeat && targetDir !== dir) return "blocked";
  if (target.parent.type.spec.code) {
    if (extend) return null;
    return state.tr.setSelection(found).scrollIntoView();
  }
  const segments = textblockSegments(target.parent, targetDir);
  const seg = forward ? segments[0]! : segments[segments.length - 1]!;
  return moveToSegmentEdge(
    state,
    { blockStart: target.start(), dir: targetDir },
    seg,
    forward ? "start" : "end",
    extend,
  );
}

export interface HorizontalMotionOptions {
  /** Move only the selection head (Shift). */
  extend?: boolean;
  /** Move by word (Ctrl, or Option on macOS). */
  word?: boolean;
  /** Whether the characters after two document positions are drawn on one row. */
  sameRow?: (a: number, b: number) => boolean;
  /** The key event is an auto-repeat of a held key. */
  repeat?: boolean;
}

/**
 * Visual horizontal caret stepping inside mixed-BiDi textblocks, pausing on both
 * sides of every opposite-direction seam and updating stored marks when crossing
 * between different inline mark runs (e.g. prose ↔ inline `code`).
 *
 * `null` leaves the key to the browser; `"blocked"` means it must do nothing.
 */
export function moveVisualHorizontal(
  state: EditorState,
  key: "ArrowLeft" | "ArrowRight",
  base: TextDirection,
  { extend = false, word = false, sameRow, repeat = false }: HorizontalMotionOptions = {},
): Transaction | "blocked" | null {
  const ctx = state.selection.empty || extend ? caretContext(state, base) : null;
  if (!ctx) return null;
  const { dir, blockStart, segments, seg, index, stop } = ctx;
  // Firefox extends selections logically, so Shift cannot be left to it even in pure RTL text.
  const handled = ctx.mixed || extend;
  const visualDelta: -1 | 1 = key === "ArrowLeft" ? -1 : 1;
  const forward = (visualDelta === 1) === (dir === "ltr");

  if (handled) {
    let next: VisualCaretStop | null;
    if (word && extend) {
      const offset = stepWordOffset(seg.text, stop.offset, forward);
      next = offset === null ? null : caretStopAt(seg.stops, offset, forward ? -1 : 1);
    } else {
      const from = blockStart + seg.start;
      const onRow = sameRow && ((a: number, b: number) => sameRow(from + a, from + b));
      const line = { text: seg.text, runs: seg.runs, baseDir: dir, sameRow: onRow };
      // Inside a run, a place between two rows is drawn at the start of the second one.
      next = word
        ? stepVisualWord(line, stop, visualDelta)
        : stepVisualRowCaret(line, stop.boundaryFlag ? stop : { ...stop, assoc: 1 }, visualDelta);
      // A row's own stops don't show that the direction changes where the row breaks; typing depends on it.
      next &&= caretStopAt(seg.stops, next.offset, next.assoc);
    }
    if (next) return moveToStop(state, blockStart + seg.start, next, extend);
    const targetSeg = segments[index + (forward ? 1 : -1)];
    if (targetSeg) return moveToSegmentEdge(state, ctx, targetSeg, forward ? "start" : "end", extend);
  } else {
    const { parentOffset, parent } = state.selection.$head;
    if (parentOffset !== (forward ? parent.content.size : 0)) return null;
  }
  return crossTextblock(state, base, dir, forward, { extend, repeat }) ?? (handled ? "blocked" : null);
}

/** Backwards-compatible alias kept for callers/tests referencing the previous name. */
export const moveLogicalHorizontal = moveVisualHorizontal;

/**
 * Home/End in a mixed segment. Returns `null` when the caret's visual row is not the segment's
 * first/last one, where the browser's row-based behaviour is the expected one.
 */
function moveToLineEdge(
  view: EditorView,
  base: TextDirection,
  edge: ParagraphEdge,
  extend: boolean,
): Transaction | null {
  const ctx = caretContext(view.state, base);
  if (!ctx || !ctx.seg.mixed) return null;
  const { seg, blockStart, dir } = ctx;
  // Rows are compared beside the text, where a run that wraps is still on the right one.
  const inner = (stop: VisualCaretStop) =>
    stop.edge ? caretStopAt(seg.stops, stop.offset, stop.edge === "start" ? 1 : -1)! : stop;
  const rectOf = (stop: VisualCaretStop) => measureCaretStopRect(view, blockStart, seg, stop);
  const target = paragraphEdgeStop(seg.stops, dir, edge);
  const here = rectOf(inner(ctx.stop));
  const there = rectOf(inner(target));
  if (here && there && !sameRow(here, there)) return null;
  return moveToStop(view.state, blockStart + seg.start, target, extend);
}

function sameMarks(
  a: readonly import("prosemirror-model").Mark[],
  b: readonly import("prosemirror-model").Mark[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!a[i]!.eq(b[i]!)) return false;
  }
  return true;
}

function firstNonEmptyText(root: Node): Text | null {
  if (root.nodeType === Node.TEXT_NODE) return (root as Text).data.length > 0 ? (root as Text) : null;
  for (let child = root.firstChild; child; child = child.nextSibling) {
    const hit = firstNonEmptyText(child);
    if (hit) return hit;
  }
  return null;
}

/** Locate the DOM text node and UTF-16 offset starting at ProseMirror position `pmPos`. */
function findTextPoint(view: EditorView, pmPos: number, blockDom: Node): { node: Text; offset: number } | null {
  let domPos: { node: Node; offset: number };
  try {
    domPos = view.domAtPos(pmPos, 1);
  } catch {
    return null;
  }
  const { node, offset } = domPos;
  if (node.nodeType === Node.TEXT_NODE) {
    const t = node as Text;
    if (offset < t.data.length) return { node: t, offset };
  } else {
    for (let i = offset; i < node.childNodes.length; i++) {
      const hit = firstNonEmptyText(node.childNodes[i]!);
      if (hit) return { node: hit, offset: 0 };
    }
  }
  // Walk forward in document order from `node` inside `blockDom` (never backward to earlier siblings).
  let cur: Node | null = node;
  while (cur && cur !== blockDom) {
    for (let sib = cur.nextSibling; sib; sib = sib.nextSibling) {
      const hit = firstNonEmptyText(sib);
      if (hit) return { node: hit, offset: 0 };
    }
    cur = cur.parentNode;
  }
  return null;
}

function graphemeRangeForStop(stops: VisualCaretStop[], stop: VisualCaretStop): [number, number] | null {
  // Find the adjacent stop in the same run to bound the exact grapheme cluster (handles ZWNJ/surrogates).
  const idx = stops.findIndex((s) => s.offset === stop.offset && s.runIndex === stop.runIndex);
  if (idx < 0) return null;
  const neighbor =
    stop.assoc === -1
      ? stop.dir === "ltr"
        ? stops[idx - 1]
        : stops[idx + 1]
      : stop.dir === "ltr"
        ? stops[idx + 1]
        : stops[idx - 1];
  if (neighbor && neighbor.runIndex === stop.runIndex && neighbor.offset !== stop.offset) {
    return [Math.min(stop.offset, neighbor.offset), Math.max(stop.offset, neighbor.offset)];
  }
  return stop.assoc === -1 ? [Math.max(0, stop.offset - 1), stop.offset] : [stop.offset, stop.offset + 1];
}

interface CaretRect {
  x: number;
  top: number;
  height: number;
}

/** Glyph boxes of different fonts on one row differ in height, so compare midpoints. */
function sameRow(a: CaretRect, b: CaretRect): boolean {
  const mid = a.top + a.height / 2;
  return mid > b.top && mid < b.top + b.height;
}

function rowCheck(view: EditorView): (a: number, b: number) => boolean {
  const rectAt = (pos: number): CaretRect | null => {
    try {
      const { left, top, bottom } = view.coordsAtPos(pos, 1);
      return { x: left, top, height: bottom - top };
    } catch {
      return null;
    }
  };
  return (a, b) => {
    const [x, y] = [rectAt(a), rectAt(b)];
    return !x || !y || sameRow(x, y) || sameRow(y, x);
  };
}

/**
 * A paragraph edge touches the outermost glyph of the embedded run on its row. That run may
 * wrap, so its far end can be on another row and the row's own extreme has to be searched.
 */
function measureEdgeStopRect(
  view: EditorView,
  blockStart: number,
  seg: SegmentInfo,
  stop: VisualCaretStop,
): CaretRect | null {
  const { stops } = seg;
  const step = stop.boundaryFlag === "left" ? 1 : -1;
  const beside = step === 1 ? 1 : stops.length - 2;
  const inner = caretStopAt(stops, stop.offset, stop.edge === "start" ? 1 : -1)!;
  const row = inner.edge ? null : measureCaretStopRect(view, blockStart, seg, inner);
  for (let i = beside; stops[i]?.runIndex === stops[beside]!.runIndex; i += step) {
    const rect = measureCaretStopRect(view, blockStart, seg, stops[i]!);
    if (rect && (!row || sameRow(rect, row))) return rect;
  }
  return row;
}

/** Measure exact viewport coordinates of a visual caret stop via the attached character's glyph rect. */
function measureCaretStopRect(
  view: EditorView,
  blockStart: number,
  seg: SegmentInfo,
  stop: VisualCaretStop,
): CaretRect | null {
  if (typeof Range === "undefined" || typeof Range.prototype.getClientRects !== "function") return null;
  if (stop.edge) return measureEdgeStopRect(view, blockStart, seg, stop);
  const span = graphemeRangeForStop(seg.stops, stop);
  if (!span || span[0] >= span[1]) return null;
  const pmFrom = blockStart + seg.start + span[0];
  const pmTo = blockStart + seg.start + span[1];

  let rect: DOMRect | null = null;
  const $from = view.state.doc.resolve(pmFrom);
  if ($from.nodeAfter && !$from.nodeAfter.isText) {
    const atomDom = view.nodeDOM(pmFrom);
    if (atomDom instanceof Element) {
      const r = atomDom.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) rect = r;
    }
  } else {
    const blockDom = view.nodeDOM(blockStart - 1) ?? view.dom;
    const pt = findTextPoint(view, pmFrom, blockDom);
    if (pt) {
      const range = view.dom.ownerDocument.createRange();
      const endOff = Math.min(pt.node.data.length, pt.offset + (pmTo - pmFrom));
      range.setStart(pt.node, pt.offset);
      range.setEnd(pt.node, endOff);
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i]!;
        if (r.height > 0) {
          rect = r;
          break;
        }
      }
      if (!rect) {
        const r = range.getBoundingClientRect();
        if (r.height > 0) rect = r;
      }
    }
  }

  if (!rect) {
    try {
      const coords = view.coordsAtPos(blockStart + seg.start + stop.offset, stop.assoc);
      if (coords.bottom > coords.top) {
        return { x: coords.left, top: coords.top, height: Math.max(coords.bottom - coords.top, 14) };
      }
    } catch {
      return null;
    }
    return null;
  }

  const x =
    stop.assoc === -1 ? (stop.dir === "ltr" ? rect.right : rect.left) : stop.dir === "ltr" ? rect.left : rect.right;
  return { x, top: rect.top, height: Math.max(rect.height, 14) };
}

export function createBidiPlugin(ctx: WysiwygPluginContext): Plugin<BidiState> {
  return new Plugin<BidiState>({
    key: bidiKey,
    state: {
      init: (_config, state) => build(state, ctx.getOptions().dir),
      apply(tr, prev, _oldState, newState) {
        const base = ctx.getOptions().dir;
        const { assoc, level, dir: prefDir } = inferPreferredAssoc(tr, prev.caret, newState);
        if (base !== prev.base || tr.getMeta(uxRefreshKey)) {
          const rebuilt = base !== prev.base || tr.docChanged ? build(newState, base) : prev;
          const caret = resolveCaretAffinity(newState, base, assoc, level, prefDir);
          return { ...rebuilt, caret };
        }
        const nextDecos = tr.docChanged ? updateDecos(prev, tr) : prev;
        const caret =
          tr.docChanged || tr.selectionSet || tr.getMeta(CARET_ASSOC_META)
            ? resolveCaretAffinity(newState, base, assoc, level, prefDir)
            : prev.caret;
        if (nextDecos === prev && caret === prev.caret) return prev;
        return { decos: nextDecos.decos, entries: nextDecos.entries, base: prev.base, caret };
      },
    },
    appendTransaction(transactions, oldState, newState) {
      // Keep non-inclusive marks (e.g. `link`) active across consecutive keystrokes when the
      // user explicitly stepped onto the inside-link stop of a BiDi seam and is typing into it.
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const prevCaret = bidiKey.getState(oldState)?.caret;
      const nextCaret = bidiKey.getState(newState)?.caret;
      if (!prevCaret?.flag || !nextCaret?.flag || nextCaret.assoc !== -1) return null;
      const sel = newState.selection;
      if (!(sel instanceof TextSelection) || !sel.$cursor) return null;
      const $c = sel.$cursor;
      const before = $c.nodeBefore;
      if (!before || !before.isText || !before.marks.some((m) => m.type.spec.inclusive === false)) return null;
      const after = $c.nodeAfter;
      if (after && after.isText && sameMarks(before.marks, after.marks)) return null;
      const active = newState.storedMarks;
      if (active && sameMarks(active, before.marks)) return null;
      return newState.tr.setStoredMarks(before.marks);
    },
    view(editorView) {
      const doc = editorView.dom.ownerDocument;
      const win = doc.defaultView;
      const host = editorView.dom.parentElement;
      const overlay = doc.createElement("div");
      overlay.className = "rst-bidi-caret";
      overlay.setAttribute("aria-hidden", "true");
      overlay.hidden = true;
      host?.appendChild(overlay);

      let blinkToggle = false;
      let pendingTargetX: { x: number; y?: number; time: number } | null = null;
      let rafId = 0;

      const hideOverlay = () => {
        if (!overlay.hidden) overlay.hidden = true;
        if (editorView.dom.dataset.bidiCaret) delete editorView.dom.dataset.bidiCaret;
      };

      const currentVisualX = (): number | null => {
        if (!overlay.hidden) {
          const r = overlay.getBoundingClientRect();
          if (r.height > 0) return r.left;
        }
        const sel = doc.getSelection();
        if (sel && sel.rangeCount && sel.isCollapsed) {
          const r = sel.getRangeAt(0).getBoundingClientRect();
          if (r.height > 0) return r.left;
        }
        return null;
      };

      const syncOverlay = (restartBlink: boolean) => {
        const state = editorView.state;
        const bidiState = bidiKey.getState(state);
        const caret = bidiState?.caret ?? null;
        const readOnly = !editorView.editable;
        const flag = !readOnly ? (caret?.flag ?? null) : null;

        if (flag) editorView.dom.dataset.bidiFlag = flag;
        else delete editorView.dom.dataset.bidiFlag;
        if (flag && caret) editorView.dom.dataset.bidiDir = caret.runDir;
        else delete editorView.dom.dataset.bidiDir;

        if (!caret || !host || !editorView.hasFocus() || editorView.composing) {
          hideOverlay();
          return;
        }

        const sel = state.selection;
        if (!(sel instanceof TextSelection) || !sel.$cursor) {
          hideOverlay();
          return;
        }
        const $c = sel.$cursor;
        const dir = directionAt(state, $c.pos, ctx.getOptions().dir);
        const segments = textblockSegments($c.parent, dir);
        const { seg } = segmentAtOffset(segments, $c.parentOffset);
        const stop = caretStopAt(seg.stops, $c.parentOffset - seg.start, caret.assoc, caret.level);
        // Browsers draw a caret at the start of a wrapped row on the paragraph's side, even inside
        // a run of the other direction.
        const rowStart =
          !readOnly &&
          stop?.boundaryFlag === null &&
          stop.dir !== dir &&
          stop.offset > 0 &&
          !rowCheck(editorView)($c.pos - 1, $c.pos);
        if (!stop || (!flag && !rowStart)) {
          hideOverlay();
          return;
        }

        const drawn: VisualCaretStop = rowStart ? { ...stop, assoc: 1 } : stop;
        const rect = measureCaretStopRect(editorView, $c.start(), seg, drawn);
        if (!rect) {
          hideOverlay();
          return;
        }
        overlay.hidden = false;
        // Position relative to the actual offsetParent's padding-box origin, accounting for
        // RTL left scrollbars (`clientLeft`), borders (`clientTop`), and scroll offsets.
        const op = (overlay.offsetParent as HTMLElement | null) ?? host;
        const opRect = op.getBoundingClientRect();
        overlay.style.left = `${rect.x - opRect.left - op.clientLeft + op.scrollLeft}px`;
        overlay.style.top = `${rect.top - opRect.top - op.clientTop + op.scrollTop}px`;
        overlay.style.height = `${rect.height}px`;
        overlay.dataset.flag = stop.boundaryFlag ?? "";
        overlay.dataset.dir = stop.dir;
        if (restartBlink) {
          blinkToggle = !blinkToggle;
          overlay.dataset.blink = blinkToggle ? "a" : "b";
        }
        editorView.dom.dataset.bidiCaret = "true";
      };

      const disambiguateTargetX = (consume: boolean) => {
        if (!pendingTargetX) return;
        const target = pendingTargetX;
        if (consume) pendingTargetX = null;
        if (Date.now() - target.time > 400) {
          pendingTargetX = null;
          return;
        }
        const state = editorView.state;
        const sel = state.selection;
        if (!(sel instanceof TextSelection) || !sel.$cursor) return;
        const $c = sel.$cursor;
        if (!$c.parent.isTextblock || $c.parent.type.spec.code) return;
        const dir = directionAt(state, $c.pos, ctx.getOptions().dir);
        const segments = textblockSegments($c.parent, dir);
        const { seg } = segmentAtOffset(segments, $c.parentOffset);
        const rel = $c.parentOffset - seg.start;
        const blockStart = $c.start();
        // A click in the margin beyond an embedded run means the paragraph's edge, not a spot in that run.
        for (const stop of consume && target.y !== undefined ? seg.stops : []) {
          const r = stop.edge && measureCaretStopRect(editorView, blockStart, seg, stop);
          if (!r || target.y! < r.top || target.y! > r.top + r.height) continue;
          if (stop.boundaryFlag === "left" ? target.x >= r.x : target.x <= r.x) continue;
          editorView.dispatch(moveToStop(state, blockStart + seg.start, stop, false));
          return;
        }
        const candidates = seg.stops.filter((s) => s.offset === rel);
        if (candidates.length < 2) return;
        let best: VisualCaretStop | null = null;
        let bestDist = Infinity;
        for (const cand of candidates) {
          const r = measureCaretStopRect(editorView, blockStart, seg, cand);
          if (!r) continue;
          const dist = Math.abs(r.x - target.x);
          if (dist < bestDist) {
            bestDist = dist;
            best = cand;
          }
        }
        const cur = bidiKey.getState(state)?.caret;
        if (best && (!cur || cur.assoc !== best.assoc)) {
          editorView.dispatch(
            state.tr.setMeta(CARET_ASSOC_META, { assoc: best.assoc, level: best.level } satisfies CaretAssocMeta),
          );
        }
      };

      const scheduleSync = () => {
        if (!win) return;
        if (rafId) win.cancelAnimationFrame(rafId);
        rafId = win.requestAnimationFrame(() => {
          rafId = 0;
          syncOverlay(false);
        });
      };

      let clickRafId = 0;
      const onMouseDown = (e: MouseEvent) => {
        if (e.button === 0) pendingTargetX = { x: e.clientX, y: e.clientY, time: Date.now() };
      };
      const onMouseUp = (e: MouseEvent) => {
        if (e.button !== 0) return;
        pendingTargetX = { x: e.clientX, y: e.clientY, time: Date.now() };
        if (!win) {
          disambiguateTargetX(true);
          return;
        }
        if (clickRafId) win.cancelAnimationFrame(clickRafId);
        clickRafId = win.requestAnimationFrame(() => {
          clickRafId = 0;
          disambiguateTargetX(true);
        });
      };
      const onKeyDown = (e: KeyboardEvent) => {
        // Any other key ends the vertical move; its target must not capture a horizontal step.
        pendingTargetX = null;
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        const x = currentVisualX();
        if (x != null) pendingTargetX = { x, time: Date.now() };
      };
      const onFocus = () => syncOverlay(true);
      const onBlur = () => hideOverlay();
      const onResize = () => scheduleSync();

      editorView.dom.addEventListener("mousedown", onMouseDown);
      editorView.dom.addEventListener("mouseup", onMouseUp);
      editorView.dom.addEventListener("keydown", onKeyDown, true);
      editorView.dom.addEventListener("focus", onFocus);
      editorView.dom.addEventListener("blur", onBlur);
      // The overlay hides while composing, and ending a composition may not update the view.
      editorView.dom.addEventListener("compositionend", scheduleSync);
      win?.addEventListener("resize", onResize);

      syncOverlay(false);

      return {
        update(view, prevState) {
          if (pendingTargetX && !view.state.selection.eq(prevState.selection)) {
            disambiguateTargetX(false);
          }
          const selChanged =
            !view.state.selection.eq(prevState.selection) ||
            bidiKey.getState(view.state)?.caret !== bidiKey.getState(prevState)?.caret;
          syncOverlay(selChanged);
        },
        destroy() {
          if (rafId && win) win.cancelAnimationFrame(rafId);
          if (clickRafId && win) win.cancelAnimationFrame(clickRafId);
          editorView.dom.removeEventListener("mousedown", onMouseDown);
          editorView.dom.removeEventListener("mouseup", onMouseUp);
          editorView.dom.removeEventListener("keydown", onKeyDown, true);
          editorView.dom.removeEventListener("focus", onFocus);
          editorView.dom.removeEventListener("blur", onBlur);
          editorView.dom.removeEventListener("compositionend", scheduleSync);
          win?.removeEventListener("resize", onResize);
          overlay.remove();
          delete editorView.dom.dataset.bidiCaret;
          delete editorView.dom.dataset.bidiFlag;
          delete editorView.dom.dataset.bidiDir;
        },
      };
    },
    props: {
      decorations: (state) => bidiKey.getState(state)?.decos ?? null,
      handleKeyDown(view, event) {
        if (event.isComposing || view.composing) return false;
        const base = ctx.getOptions().dir;
        const { key, shiftKey: extend, repeat } = event;
        const { ctrlKey, altKey, metaKey } = event;
        const modifiers = [ctrlKey && "ctrl", altKey && "alt", metaKey && "meta"].filter(Boolean).join("+");
        const arrow = key === "ArrowLeft" || key === "ArrowRight";
        const sameRow = rowCheck(view);
        let tr: Transaction | "blocked" | null = null;
        if (arrow && modifiers === (IS_MAC ? "alt" : "ctrl"))
          tr = moveVisualHorizontal(view.state, key, base, { extend, word: true, sameRow, repeat });
        else if (arrow && IS_MAC && modifiers === "meta") {
          // macOS keyboards have no Home/End; Cmd+arrow is the visual side of the line.
          const ltr = directionAt(view.state, view.state.selection.head, base) === "ltr";
          tr = moveToLineEdge(view, base, (key === "ArrowRight") === ltr ? "end" : "start", extend);
        } else if (modifiers) return false;
        else if (key === "Home" || key === "End")
          tr = moveToLineEdge(view, base, key === "Home" ? "start" : "end", extend);
        else if (arrow) tr = moveVisualHorizontal(view.state, key, base, { extend, sameRow, repeat });
        if (!tr) return false;
        if (tr !== "blocked") view.dispatch(tr);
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
  const entries = new Map<PMNode, TextDirection>();
  const decos: Decoration[] = [];
  let ctxDir = base;
  doc.forEach((child, offset) => {
    if (!participates(child)) return;
    const r = compute(child, ctxDir);
    entries.set(child, ctxDir);
    decos.push(...makeDecos(r, offset));
    ctxDir = r.dir;
  });
  for (const d of DecorationSet.create(doc, decos).find()) {
    const dir = (d.spec as { rstDir?: TextDirection }).rstDir;
    if (!dir) continue;
    const node = doc.nodeAt(d.from);
    out.push({ pos: d.from, type: node?.type.name ?? "?", dir });
  }
  return out.sort((a, b) => a.pos - b.pos);
}
