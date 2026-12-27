import { syntaxTree } from "@codemirror/language";
import {
  CharCategory,
  EditorSelection,
  EditorState,
  Facet,
  Prec,
  RangeSetBuilder,
  type Extension,
  type Line,
  type SelectionRange,
} from "@codemirror/state";
import {
  Decoration,
  Direction,
  EditorView,
  RectangleMarker,
  ViewPlugin,
  keymap,
  layer,
  type Command,
  type DecorationSet,
  type Rect,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode, Tree } from "@lezer/common";
import {
  buildVisualCaretStops,
  caretStopAt,
  detectLineDirection,
  findAttachedSymbols,
  findLtrIslands,
  hasRtl,
  paragraphEdgeStop,
  resolveBidiRuns,
  stepVisualCaret,
  stepVisualRowCaret,
  stepVisualWord,
  type BidiIsolate,
  type BidiRun,
  type ParagraphEdge,
  type TextDirection,
  type TextRange,
  type VisualCaretStop,
} from "@raasta/core";
import { VERBATIM_BLOCKS } from "./language.js";
import { layerOrigin, selectionLayer } from "./selection-layer.js";

export type LineKind = "prose" | "code" | "table" | "heading";

export interface LineInfo {
  dir: TextDirection;
  kind: LineKind;
  /** Heading level for `heading` lines. */
  level?: number;
}

/** Direction used for empty/neutral content when nothing else decides (from `options.dir`). */
export const baseDirection = Facet.define<TextDirection, TextDirection>({
  combine: (v) => v[v.length - 1] ?? "ltr",
});

interface LineContext {
  verbatim: boolean;
  table: SyntaxNode | null;
  heading: number;
  /** Start of the top-level block (child of Document), or -1 between blocks. */
  top: number;
}

const HEADING_RE = /^(?:ATXHeading|SetextHeading)(\d)$/;

function contextFor(tree: Tree, text: string, lineFrom: number): LineContext {
  const ctx: LineContext = { verbatim: false, table: null, heading: 0, top: -1 };
  let end = text.length;
  while (end > 0 && (text[end - 1] === " " || text[end - 1] === "\t")) end--;
  const empty = end === 0 || text.slice(0, end).trim() === "";
  // The last visible character belongs to the innermost block on the line, even for indented fences.
  const pos = empty ? lineFrom : lineFrom + end;
  let node: SyntaxNode | null = tree.resolveInner(pos, empty ? 1 : -1);
  for (; node; node = node.parent) {
    if (empty && !(node.from < pos && pos < node.to) && node.parent) continue;
    const name = node.name;
    if (VERBATIM_BLOCKS.has(name)) ctx.verbatim = true;
    else if (name === "Table") ctx.table = node;
    else {
      const m = HEADING_RE.exec(name);
      if (m && !ctx.heading && lineFrom <= node.from) ctx.heading = Number(m[1]);
    }
    if (node.parent && !node.parent.parent) ctx.top = node.from;
  }
  return ctx;
}

/** Direction shared by every row of a table: the first row with strong text decides. */
function tableDirection(state: EditorState, table: SyntaxNode): TextDirection | null {
  const first = state.doc.lineAt(table.from).number;
  const last = state.doc.lineAt(table.to).number;
  for (let n = first; n <= last; n++) {
    const d = detectLineDirection(state.doc.line(n).text);
    if (d) return d;
  }
  return null;
}

const MAX_LOOKBACK = 400;

/**
 * Direction and kind for lines `fromLine..toLine` (1-based, inclusive).
 *
 * - Verbatim blocks (code, math, front matter, JSX/HTML flow, ESM) are always LTR.
 * - All rows of a table share the direction of its first row with strong text.
 * - Neutral lines inherit from the previous decided line of the same top-level block,
 *   otherwise the base direction.
 */
export function computeLineInfos(
  state: EditorState,
  tree: Tree,
  fromLine: number,
  toLine: number,
  base: TextDirection,
): LineInfo[] {
  const doc = state.doc;
  toLine = Math.min(toLine, doc.lines);
  // Start at the top-level block of the first line so inheritance sees earlier lines.
  let start = fromLine;
  const firstCtx = contextFor(tree, doc.line(fromLine).text, doc.line(fromLine).from);
  if (firstCtx.top >= 0) start = Math.max(doc.lineAt(firstCtx.top).number, fromLine - MAX_LOOKBACK, 1);

  const out: LineInfo[] = [];
  const tableDirs = new Map<number, TextDirection>();
  let currentTop = -2;
  let inherited: TextDirection | null = null;

  for (let n = start; n <= toLine; n++) {
    const line = doc.line(n);
    const ctx = n === fromLine ? firstCtx : contextFor(tree, line.text, line.from);
    if (ctx.top !== currentTop || ctx.top < 0) {
      currentTop = ctx.top;
      inherited = null;
    }
    let info: LineInfo;
    if (ctx.verbatim) info = { dir: "ltr", kind: "code" };
    else if (ctx.table) {
      let d = tableDirs.get(ctx.table.from);
      if (!d) {
        d = tableDirection(state, ctx.table) ?? inherited ?? base;
        tableDirs.set(ctx.table.from, d);
      }
      info = { dir: d, kind: "table" };
    } else {
      const own = detectLineDirection(line.text);
      if (own) inherited = own;
      info = { dir: own ?? inherited ?? base, kind: ctx.heading ? "heading" : "prose" };
      if (ctx.heading) info.level = ctx.heading;
    }
    if (n >= fromLine) out.push(info);
  }
  return out;
}

export function lineInfoAt(state: EditorState, tree: Tree, lineNumber: number): LineInfo {
  return computeLineInfos(state, tree, lineNumber, lineNumber, state.facet(baseDirection))[0]!;
}

const ISOLATE_NODES = new Set(["InlineCode", "InlineMath", "URL", "Autolink", "JsxTag", "JsxExpression", "HTMLTag"]);

function mergeRanges(ranges: TextRange[]): TextRange[] {
  ranges.sort((a, b) => a.from - b.from || b.to - a.to);
  const out: TextRange[] = [];
  for (const r of ranges) {
    if (r.to <= r.from) continue;
    const last = out[out.length - 1];
    if (last && r.from < last.to) last.to = Math.max(last.to, r.to);
    else out.push({ ...r });
  }
  return out;
}

/**
 * Document ranges inside one line that render as isolated LTR runs: inline code,
 * math, URLs/link destinations, JSX/HTML tags and `{expressions}`. Syntax-tree
 * nodes are merged with core's regex islands, which also catch half-typed syntax.
 */
export function lineIsolates(tree: Tree, text: string, lineFrom: number): TextRange[] {
  const ranges: TextRange[] = findLtrIslands(text).map((r) => ({ from: lineFrom + r.from, to: lineFrom + r.to }));
  const lineTo = lineFrom + text.length;
  tree.iterate({
    from: lineFrom,
    to: lineTo,
    enter(node) {
      if (!ISOLATE_NODES.has(node.name)) return;
      let from = Math.max(node.from, lineFrom);
      const to = Math.min(node.to, lineTo);
      // Link destinations isolate together with their parentheses so `)` never mirrors.
      if (node.name === "URL" && node.node.parent?.name === "Link" && text[from - lineFrom - 1] === "(") from--;
      ranges.push({ from, to });
      return false;
    },
  });
  // Separate isolates reverse the order of tags, labels and operators inside an RTL paragraph.
  // Keep the browser and CodeMirror on the same visual run, without absorbing RTL children.
  const out: TextRange[] = [];
  let previousTag: string | undefined;
  for (const range of mergeRanges(ranges)) {
    const token = text.slice(range.from - lineFrom, range.to - lineFrom);
    const tag = /^<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>$/.test(token) ? token : undefined;
    const last = out[out.length - 1];
    if (last && previousTag && tag) {
      const gap = text.slice(last.to - lineFrom, range.from - lineFrom);
      const insideElement = !previousTag.startsWith("</") && !previousTag.endsWith("/>");
      if ((insideElement && !hasRtl(gap)) || /^[\t +|&/=-]*$/.test(gap)) {
        last.to = range.to;
        previousTag = tag;
        continue;
      }
    }
    out.push(range);
    previousTag = tag;
  }
  return out;
}

interface LineBidi {
  runs: BidiRun[];
  /** Ranges the browser and CodeMirror must isolate to lay the line out as `runs`. */
  isolates: BidiIsolate[];
}

/**
 * CodeMirror knows no way to change the direction of single characters, so a run with attached
 * symbols (`<div`, `C++`) is isolated as a whole.
 */
function lineBidi(tree: Tree, text: string, lineFrom: number, dir: TextDirection): LineBidi {
  if (!hasRtl(text)) return { runs: resolveBidiRuns(text, dir), isolates: [] };
  const islands = lineIsolates(tree, text, lineFrom).map((r) => ({
    from: r.from - lineFrom,
    to: r.to - lineFrom,
    dir: "ltr" as const,
  }));
  const masked = text.split("");
  const mask = (from: number, to: number, char: string) => masked.fill(char, from, to);
  // Markdown's own markers are not symbols of the text.
  tree.iterate({
    from: lineFrom,
    to: lineFrom + text.length,
    enter(node) {
      if (/(?:Mark|Delimiter)$/.test(node.name) && node.to > node.from)
        mask(Math.max(node.from - lineFrom, 0), Math.min(node.to - lineFrom, text.length), " ");
    },
  });
  for (const r of islands) mask(r.from, r.to, "\ufffc");
  const attached = findAttachedSymbols(masked.join(""), dir);
  const runs = resolveBidiRuns(text, dir, islands, attached);
  if (!attached.length) return { runs, isolates: islands };

  const phrases: BidiIsolate[] = [];
  for (const run of [...runs].sort((a, b) => a.from - b.from)) {
    if (run.level <= (dir === "rtl" ? 1 : 0)) continue;
    const last = phrases[phrases.length - 1];
    if (last?.to === run.from) last.to = run.to;
    else phrases.push({ from: run.from, to: run.to, dir: dir === "rtl" ? "ltr" : "rtl" });
  }
  const isolates = [...islands, ...phrases.filter((p) => attached.some((r) => r.from < p.to && r.to > p.from))];
  return { runs, isolates: isolates.sort((a, b) => a.from - b.from || b.to - a.to) };
}

const rtlIsolate = Decoration.mark({
  class: "rst-isolate",
  attributes: { dir: "rtl" },
  bidiIsolate: Direction.RTL,
});

const ltrIsolate = Decoration.mark({
  class: "rst-isolate",
  attributes: { dir: "ltr" },
  bidiIsolate: Direction.LTR,
});

const lineDecoCache = new Map<string, Decoration>();
function lineDeco(info: LineInfo): Decoration {
  const cls =
    info.kind === "code"
      ? "rst-line-code"
      : info.kind === "table"
        ? "rst-line-table"
        : info.kind === "heading"
          ? `rst-line-heading rst-line-h${info.level}`
          : "rst-line-prose";
  const key = `${info.dir}|${cls}`;
  let deco = lineDecoCache.get(key);
  if (!deco) lineDecoCache.set(key, (deco = Decoration.line({ class: cls, attributes: { dir: info.dir, "data-rst-dir": info.dir } })));
  return deco;
}

interface BidiDecorations {
  lines: DecorationSet;
  isolates: DecorationSet;
}

function buildDecorations(view: EditorView): BidiDecorations {
  const { state } = view;
  const tree = syntaxTree(state);
  const base = state.facet(baseDirection);
  const lines = new RangeSetBuilder<Decoration>();
  const isolates = new RangeSetBuilder<Decoration>();
  let lastLine = 0;
  for (const { from, to } of view.visibleRanges) {
    let first = state.doc.lineAt(from).number;
    const last = state.doc.lineAt(to).number;
    if (first <= lastLine) first = lastLine + 1;
    if (first > last) continue;
    const infos = computeLineInfos(state, tree, first, last, base);
    for (let n = first; n <= last; n++) {
      const info = infos[n - first]!;
      const line = state.doc.line(n);
      lines.add(line.from, line.from, lineDeco(info));
      if (info.kind !== "code") {
        for (const r of lineBidi(tree, line.text, line.from, info.dir).isolates)
          isolates.add(line.from + r.from, line.from + r.to, r.dir === "rtl" ? rtlIsolate : ltrIsolate);
      }
    }
    lastLine = last;
  }
  return { lines: lines.finish(), isolates: isolates.finish() };
}

function lineRuns(view: EditorView, line: Line): { runs: BidiRun[]; baseDir: TextDirection } {
  const dir = view.textDirectionAt(line.from);
  const spans = view.bidiSpans(line);
  // CodeMirror orders spans in paragraph reading direction; reverse for RTL so stops run left-to-right.
  const ordered = dir === Direction.RTL ? [...spans].reverse() : spans;
  const runs: BidiRun[] = ordered.map((s) => ({
    from: s.from,
    to: s.to,
    level: s.level,
    dir: s.dir === Direction.RTL ? "rtl" : "ltr",
  }));
  return { runs, baseDir: dir === Direction.RTL ? "rtl" : "ltr" };
}

function lineVisualStops(view: EditorView, line: Line): VisualCaretStop[] {
  const { runs, baseDir } = lineRuns(view, line);
  return buildVisualCaretStops(line.text, runs, baseDir);
}

/** Pure-state visual stops (safe inside `ViewPlugin` constructor/update without reading layout). */
function stateLineVisualStops(state: EditorState, line: Line): VisualCaretStop[] {
  const tree = syntaxTree(state);
  const info = lineInfoAt(state, tree, line.number);
  const runs =
    info.kind === "code"
      ? resolveBidiRuns(line.text, info.dir)
      : lineBidi(tree, line.text, line.from, info.dir).runs;
  return buildVisualCaretStops(line.text, runs, info.dir);
}

function boundaryStopForState(state: EditorState): VisualCaretStop | null {
  if (state.readOnly) return null;
  const main = state.selection.main;
  if (!main.empty) return null;
  const line = state.doc.lineAt(main.head);
  if (!line.length) return null;
  const stops = stateLineVisualStops(state, line);
  const stop = caretStopAt(stops, main.head - line.from, main.assoc, main.bidiLevel);
  return stop?.boundaryFlag ? stop : null;
}

const bidiPlugin = ViewPlugin.fromClass(
  class {
    decorations: BidiDecorations;
    private dom: HTMLElement;
    constructor(view: EditorView) {
      this.dom = view.dom;
      this.decorations = buildDecorations(view);
      this.syncFlag(view.state);
    }
    update(u: ViewUpdate) {
      const decosChanged =
        u.docChanged ||
        u.viewportChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state) ||
        u.startState.facet(baseDirection) !== u.state.facet(baseDirection);
      if (decosChanged) this.decorations = buildDecorations(u.view);
      if (decosChanged || u.selectionSet || u.focusChanged || u.startState.readOnly !== u.state.readOnly) {
        this.syncFlag(u.state);
      }
    }
    /** The arrow's side and its growth direction are independent, so both are exposed. */
    private syncFlag(state: EditorState) {
      const stop = boundaryStopForState(state);
      const { dataset } = this.dom;
      if (mainEdge(state)) dataset.bidiEdge = "";
      else delete dataset.bidiEdge;
      if (stop) {
        dataset.bidiFlag = stop.boundaryFlag!;
        dataset.bidiDir = stop.dir;
      } else {
        delete dataset.bidiFlag;
        delete dataset.bidiDir;
      }
    }
    destroy() {
      delete this.dom.dataset.bidiEdge;
      delete this.dom.dataset.bidiFlag;
      delete this.dom.dataset.bidiDir;
    }
  },
);

/**
 * Reading direction horizontal motion follows on `line`. An empty line has no direction of
 * its own; borrowing the neighbouring text's keeps a held arrow key moving the same way
 * instead of bouncing off every blank line between Persian paragraphs.
 */
function motionDirection(view: EditorView, line: Line): TextDirection {
  const { doc } = view.state;
  let source = line;
  while (!source.length && source.number > 1) source = doc.line(source.number - 1);
  while (!source.length && source.number < doc.lines) source = doc.line(source.number + 1);
  return view.textDirectionAt((source.length ? source : line).from) === Direction.RTL ? "rtl" : "ltr";
}

/** Caret at the logical start/end of `line`, attached to the paragraph rather than an embedded run. */
function lineEdgeCursor(view: EditorView, line: Line, edge: ParagraphEdge): SelectionRange {
  const dir = view.textDirectionAt(line.from) === Direction.RTL ? "rtl" : "ltr";
  const stop = paragraphEdgeStop(lineVisualStops(view, line), dir, edge);
  return EditorSelection.cursor(line.from + stop.offset, stop.assoc, stop.level);
}

/** Cross to the next/previous line (optionally past empty ones), or `null` at the document edge. */
function crossLine(view: EditorView, line: Line, forward: boolean, skipEmpty = false): SelectionRange | null {
  const { doc } = view.state;
  const step = forward ? 1 : -1;
  let n = line.number + step;
  while (skipEmpty && n > 1 && n < doc.lines && !doc.line(n).length) n += step;
  if (n < 1 || n > doc.lines) return null;
  return lineEdgeCursor(view, doc.line(n), forward ? "start" : "end");
}

/** Whether two characters of `line`, by offset, are drawn on one row. */
function rowCheck(view: EditorView, line: Line): (a: number, b: number) => boolean {
  return (a, b) => {
    const [x, y] = [view.coordsAtPos(line.from + a, 1), view.coordsAtPos(line.from + b, 1)];
    return !x || !y || (x.top < y.bottom && x.bottom > y.top);
  };
}

/**
 * Step one visual stop left (`visualDelta = -1`) or right (`visualDelta = +1`),
 * pausing at both sides of every opposite-direction seam before crossing into the
 * adjacent run. Steps onto the neighbouring line at visual line edges.
 */
function stepVisualInSource(view: EditorView, range: SelectionRange, visualDelta: -1 | 1): SelectionRange {
  const line = view.state.doc.lineAt(range.head);
  const { runs, baseDir } = lineRuns(view, line);
  const sameRow = view.lineWrapping && runs.length > 1 ? rowCheck(view, line) : undefined;
  const at = { offset: range.head - line.from, assoc: range.assoc, level: range.bidiLevel };
  const next = stepVisualRowCaret({ text: line.text, runs, baseDir, sameRow }, at, visualDelta);
  if (next) return EditorSelection.cursor(line.from + next.offset, next.assoc, next.level);
  return crossLine(view, line, (visualDelta === 1) === (motionDirection(view, line) === "ltr")) ?? range;
}

/** CodeMirror's word groups, one number per group and `-1` for spaces. */
function wordGroups(state: EditorState, line: Line): number[] {
  const category = state.charCategorizer(line.from);
  const out: number[] = [];
  let previous: CharCategory | null = null;
  let group = -1;
  for (const char of line.text) {
    const current = char === "\u200c" ? CharCategory.Word : category(char);
    if (current !== previous) group++;
    previous = current;
    for (let i = 0; i < char.length; i++) out.push(current === CharCategory.Space ? -1 : group);
  }
  return out;
}

/** Word motion in a line with both directions. CodeMirror's own goes back up through a run that wraps. */
function mixedLineWord(view: EditorView, line: Line, visualDelta: -1 | 1): SelectionRange | null {
  const { head, assoc, bidiLevel } = view.state.selection.main;
  const sameRow = rowCheck(view, line);
  const { runs, baseDir } = lineRuns(view, line);
  const from = caretStopAt(buildVisualCaretStops(line.text, runs, baseDir), head - line.from, assoc, bidiLevel)!;
  const words = wordGroups(view.state, line);
  const stop = stepVisualWord({ text: line.text, runs, baseDir, sameRow, words }, from, visualDelta);
  return stop && EditorSelection.cursor(line.from + stop.offset, stop.assoc, stop.level);
}

/**
 * Word motion is CodeMirror's inside a line of one direction, and when selecting. Leaving the line from its logical edge follows the
 * same rules as the plain arrows, so it always lands on the next line's paragraph edge.
 */
function wordAcrossLines(visualDelta: -1 | 1, extend: boolean): Command {
  return (view) => {
    const { main, ranges } = view.state.selection;
    if (ranges.length > 1 || (!main.empty && !extend)) return false;
    const line = view.state.doc.lineAt(main.head);
    const forward = (visualDelta === 1) === (motionDirection(view, line) === "ltr");
    const mixed = !extend && line.length > 0 && view.bidiSpans(line).length > 1;
    if (!mixed && main.head !== (forward ? line.to : line.from)) return false;
    const head = (mixed && mixedLineWord(view, line, visualDelta)) || crossLine(view, line, forward, true);
    if (head) {
      const selection = extend
        ? EditorSelection.range(main.anchor, head.head, undefined, head.bidiLevel ?? undefined, head.assoc)
        : head;
      view.dispatch({ selection: EditorSelection.create([selection]), scrollIntoView: true, userEvent: "select" });
    }
    return true;
  };
}

/**
 * Between lines of opposite direction the same arrow key means "forward" on one and "back" on
 * the other, so a held key would alternate between them forever. Auto-repeat therefore never
 * goes back across such a boundary; a fresh key press still does.
 */
function blocksRepeat(view: EditorView, event: KeyboardEvent): boolean {
  if (!event.repeat || event.metaKey) return false;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return false;
  const { main } = view.state.selection;
  const line = view.state.doc.lineAt(main.head);
  if (line.number === 1 || main.head !== line.from) return false;
  const dir = motionDirection(view, line);
  if ((event.key === "ArrowRight") === (dir === "ltr")) return false;
  if (motionDirection(view, view.state.doc.line(line.number - 1)) === dir) return false;
  // Selecting by word leaves the line from either stop at its start.
  if (event.shiftKey && (event.ctrlKey || event.altKey)) return true;
  return stepVisualCaret(lineVisualStops(view, line), 0, main.assoc, dir === "ltr" ? -1 : 1, main.bidiLevel) === null;
}

/** Rows break in logical order, so a wrapped row's start/end is found by offset, whatever its visual order. */
function visualRowEdge(
  view: EditorView,
  line: Line,
  head: number,
  row: { top: number; bottom: number },
  forward: boolean,
): number {
  const side = forward ? -1 : 1;
  const mid = (row.top + row.bottom) / 2;
  let inside = head;
  let outside = forward ? line.to + 1 : line.from - 1;
  while (Math.abs(outside - inside) > 1) {
    const probe = (inside + outside) >> 1;
    const rect = view.coordsAtPos(probe, side);
    if (rect && rect.top < mid && rect.bottom > mid) inside = probe;
    else outside = probe;
  }
  return inside;
}

/**
 * Position of a paragraph-edge stop. CodeMirror measures it at the far end of the embedded run,
 * which is on another row when that run wraps; the edge belongs to the line's first/last row.
 */
function edgeStopCoords(view: EditorView, line: Line, edge: ParagraphEdge): Rect | null {
  const start = edge === "start";
  const pos = start ? line.from : line.to;
  const inner = view.coordsAtPos(pos, start ? 1 : -1);
  const outer = view.coordsAtPos(pos, start ? -1 : 1);
  if (!inner || !outer || (outer.top < inner.bottom && outer.bottom > inner.top)) return outer;
  return view.coordsAtPos(visualRowEdge(view, line, pos, inner, start), start ? -1 : 1);
}

function mainEdge(state: EditorState): { line: Line; edge: ParagraphEdge } | null {
  const { head, assoc, bidiLevel } = state.selection.main;
  const line = state.doc.lineAt(head);
  if (!line.length || (head !== line.from && head !== line.to)) return null;
  const edge = caretStopAt(stateLineVisualStops(state, line), head - line.from, assoc, bidiLevel)?.edge;
  return edge ? { line, edge } : null;
}

/** Draws the caret at paragraph edges; the theme hides CodeMirror's own while `data-bidi-edge` is set. */
const edgeCaretLayer = layer({
  above: true,
  class: "rst-edge-caret",
  mount: (dom) => dom.classList.add("cm-cursorLayer"),
  update(update, dom) {
    if (update.selectionSet)
      dom.style.animationName = dom.style.animationName === "cm-blink" ? "cm-blink2" : "cm-blink";
    return update.docChanged || update.selectionSet || syntaxTree(update.startState) !== syntaxTree(update.state);
  },
  markers(view) {
    const at = mainEdge(view.state);
    const rect = at && edgeStopCoords(view, at.line, at.edge);
    if (!rect) return [];
    const origin = layerOrigin(view);
    return [
      new RectangleMarker(
        "cm-cursor cm-cursor-primary",
        rect.left - origin.left,
        rect.top - origin.top,
        null,
        rect.bottom - rect.top,
      ),
    ];
  },
});

/** A click in the margin beyond an embedded run means the paragraph's edge, not a spot in that run. */
function clickPastEdge(view: EditorView, event: MouseEvent): void {
  const { ranges, main } = view.state.selection;
  if (event.button !== 0 || event.shiftKey || ranges.length > 1 || !main.empty) return;
  const line = view.state.doc.lineAt(main.head);
  for (const stop of lineVisualStops(view, line)) {
    const rect = stop.edge && edgeStopCoords(view, line, stop.edge);
    if (!rect || event.clientY < rect.top || event.clientY > rect.bottom) continue;
    if (stop.boundaryFlag === "left" ? event.clientX >= rect.left : event.clientX <= rect.left) continue;
    const selection = EditorSelection.cursor(line.from + stop.offset, stop.assoc, stop.level);
    view.dispatch({ selection, userEvent: "select.pointer" });
    return;
  }
}

/**
 * Home/End. On the first/last visual row this is the paragraph edge; hit-testing the row's
 * far side (CodeMirror's default) would land inside an embedded run that touches it.
 */
function lineBoundary(view: EditorView, range: SelectionRange, forward: boolean): SelectionRange {
  const line = view.state.doc.lineAt(range.head);
  const edge = lineEdgeCursor(view, line, forward ? "end" : "start");
  // At a line edge the inner side is on the right row even when an embedded run there wraps.
  const inner = (pos: number) => view.coordsAtPos(pos, pos === line.from ? 1 : pos === line.to ? -1 : range.assoc || 1);
  const here = inner(range.head);
  const there = inner(edge.head);
  if (here && there && (here.bottom <= there.top || there.bottom <= here.top)) {
    const pos = visualRowEdge(view, line, range.head, here, forward);
    if (pos !== range.head) return EditorSelection.cursor(pos, forward ? -1 : 1);
  }
  if (!forward) {
    const indent = /^\s*/.exec(line.text)![0].length;
    if (indent && indent < line.length && range.head !== line.from + indent) {
      return EditorSelection.cursor(line.from + indent, 1);
    }
  }
  return edge;
}

/** `target`: a logical edge (Home/End) or a visual side (Cmd+arrows on macOS, which has no Home/End keys). */
function lineBoundaryCommand(target: ParagraphEdge | "left" | "right", extend: boolean): Command {
  return (view) => {
    const ranges = view.state.selection.ranges.map((r) => {
      const ltr = view.textDirectionAt(r.head) === Direction.LTR;
      const head = lineBoundary(view, r, target === "end" || target === (ltr ? "right" : "left"));
      return extend
        ? EditorSelection.range(r.anchor, head.head, undefined, head.bidiLevel ?? undefined, head.assoc)
        : head;
    });
    const selection = EditorSelection.create(ranges, view.state.selection.mainIndex);
    if (!selection.eq(view.state.selection, true)) {
      view.dispatch({ selection, scrollIntoView: true, userEvent: "select" });
    }
    return true;
  };
}

/**
 * Single-character visual motion in paragraph reading direction (`forward = true` moves
 * right in LTR lines and left in RTL lines), including two-step stops at RTL↔LTR seams.
 */
export function moveCharVisually(view: EditorView, range: SelectionRange, forward: boolean): SelectionRange {
  const line = view.state.doc.lineAt(range.head);
  const lineDir = view.textDirectionAt(line.from);
  const visualDelta: -1 | 1 = forward === (lineDir === Direction.LTR) ? 1 : -1;
  return stepVisualInSource(view, range, visualDelta);
}

function cursorByVisualDelta(view: EditorView, visualDelta: -1 | 1): boolean {
  const sel = EditorSelection.create(
    view.state.selection.ranges.map((r) => {
      if (r.empty) return stepVisualInSource(view, r, visualDelta);
      const lineDir = view.textDirectionAt(r.head);
      const toEnd = (visualDelta === 1) === (lineDir === Direction.LTR);
      const line = view.state.doc.lineAt(toEnd ? r.to : r.from);
      if (toEnd ? r.to === line.to : r.from === line.from) return lineEdgeCursor(view, line, toEnd ? "end" : "start");
      return EditorSelection.cursor(toEnd ? r.to : r.from, toEnd ? -1 : 1);
    }),
    view.state.selection.mainIndex,
  );
  // Consumed even when nothing moves: the default command would walk back into the line.
  if (!sel.eq(view.state.selection, true))
    view.dispatch(view.state.update({ selection: sel, scrollIntoView: true, userEvent: "select" }));
  return true;
}

function selectByVisualDelta(view: EditorView, visualDelta: -1 | 1): boolean {
  const sel = EditorSelection.create(
    view.state.selection.ranges.map((r) => {
      const lineDir = view.textDirectionAt(r.head);
      const forward = (visualDelta === 1) === (lineDir === Direction.LTR);
      const range = r.undirectional && r.head >= r.anchor !== forward ? EditorSelection.range(r.head, r.anchor) : r;
      const head = stepVisualInSource(view, range, visualDelta);
      return EditorSelection.range(range.anchor, head.head, head.goalColumn, head.bidiLevel ?? undefined, head.assoc);
    }),
    view.state.selection.mainIndex,
  );
  // Consumed even when nothing moves: the default command would walk back into the line.
  if (!sel.eq(view.state.selection, true))
    view.dispatch(view.state.update({ selection: sel, scrollIntoView: true, userEvent: "select" }));
  return true;
}

const cursorCharLeft: Command = (view) => cursorByVisualDelta(view, -1);
const cursorCharRight: Command = (view) => cursorByVisualDelta(view, 1);
const selectCharLeft: Command = (view) => selectByVisualDelta(view, -1);
const selectCharRight: Command = (view) => selectByVisualDelta(view, 1);

/**
 * Attach the caret to the character just typed on input, and preserve the edited run's
 * direction across `Backspace`/`Delete` so deleting the first character of an embedded
 * run stays at that run's edge instead of jumping across it to the opposite-direction run.
 */
const typingAssocFilter = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.isUserEvent("input.type.compose")) return tr;
  const isInsert = tr.isUserEvent("input");
  const isBackwardDelete = tr.isUserEvent("delete.backward");
  const isForwardDelete = tr.isUserEvent("delete.forward");
  if (!isInsert && !isBackwardDelete && !isForwardDelete) return tr;
  const sel = tr.newSelection;
  let changed = false;
  const doc = tr.newDoc;
  const oldSel = tr.startState.selection;
  const ranges = sel.ranges.map((r, i) => {
    if (!r.empty) return r;
    const line = doc.lineAt(r.head);
    if (isInsert) {
      if (r.head > line.from && r.assoc !== -1) {
        changed = true;
        return EditorSelection.cursor(r.head, -1);
      }
      return r;
    }
    // Deletion: keep the caret in the run direction it was editing when landing on a split seam.
    const oldRange = oldSel.ranges[i];
    let wantAssoc: -1 | 1 = isForwardDelete ? 1 : -1;
    if (oldRange) {
      const oldLine = tr.startState.doc.lineAt(oldRange.head);
      const oldStop = caretStopAt(
        stateLineVisualStops(tr.startState, oldLine),
        oldRange.head - oldLine.from,
        oldRange.assoc,
        oldRange.bidiLevel,
      );
      if (oldStop) {
        const oldInfo = lineInfoAt(tr.startState, syntaxTree(tr.startState), oldLine.number);
        const newDir = oldInfo.kind === "code" ? "ltr" : (detectLineDirection(line.text) ?? oldInfo.dir);
        const newIsolates =
          oldInfo.kind !== "code" && hasRtl(line.text)
            ? findLtrIslands(line.text).map((iso) => ({ from: iso.from, to: iso.to, dir: "ltr" as const }))
            : undefined;
        const attached = oldInfo.kind === "code" ? [] : findAttachedSymbols(line.text, newDir);
        const newRuns = resolveBidiRuns(line.text, newDir, newIsolates, attached);
        const newStops = buildVisualCaretStops(line.text, newRuns, newDir);
        const rel = r.head - line.from;
        const matches = newStops.filter((s) => s.offset === rel);
        const sameDir = matches.length > 1 ? matches.find((s) => s.dir === oldStop.dir) : undefined;
        if (sameDir) {
          if (r.assoc === sameDir.assoc) return r;
          changed = true;
          return EditorSelection.cursor(r.head, sameDir.assoc);
        }
      }
    }
    if (wantAssoc === -1 && r.head <= line.from) wantAssoc = 1;
    if (wantAssoc === 1 && r.head >= line.to) wantAssoc = -1;
    if (r.assoc !== wantAssoc) {
      changed = true;
      return EditorSelection.cursor(r.head, wantAssoc);
    }
    return r;
  });
  return changed ? [tr, { selection: EditorSelection.create(ranges, sel.mainIndex), sequential: true }] : tr;
});

/**
 * Per-line `dir` (so CodeMirror's bidi-aware cursor motion uses the right
 * paragraph direction), isolated LTR runs registered with `bidiIsolatedRanges`,
 * two-step visual boundary navigation, paragraph-edge Home/End, and directional caret flag tracking.
 */
export function bidiExtension(): Extension {
  const isolates = (v: EditorView) => v.plugin(bidiPlugin)?.decorations.isolates ?? Decoration.none;
  return [
    EditorView.perLineTextDirection.of(true),
    typingAssocFilter,
    bidiPlugin,
    EditorView.decorations.of((v) => v.plugin(bidiPlugin)?.decorations.lines ?? Decoration.none),
    // Outer decorations wrap syntax highlighting, so each isolate stays one DOM element.
    EditorView.outerDecorations.of(isolates),
    EditorView.bidiIsolatedRanges.of(isolates),
    edgeCaretLayer,
    selectionLayer,
    Prec.highest(
      EditorView.domEventHandlers({
        keydown: (event, view) => blocksRepeat(view, event),
        // Deferred so CodeMirror commits its own mouse selection first.
        mouseup: (event, view) => {
          view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
            if (view.dom.isConnected) clickPastEdge(view, event);
          });
          return false;
        },
      }),
    ),
    Prec.high(
      keymap.of([
        { key: "Home", run: lineBoundaryCommand("start", false), shift: lineBoundaryCommand("start", true) },
        { key: "End", run: lineBoundaryCommand("end", false), shift: lineBoundaryCommand("end", true) },
        { mac: "Cmd-ArrowLeft", run: lineBoundaryCommand("left", false), shift: lineBoundaryCommand("left", true) },
        { mac: "Cmd-ArrowRight", run: lineBoundaryCommand("right", false), shift: lineBoundaryCommand("right", true) },
        {
          key: "Ctrl-ArrowLeft",
          mac: "Alt-ArrowLeft",
          run: wordAcrossLines(-1, false),
          shift: wordAcrossLines(-1, true),
        },
        {
          key: "Ctrl-ArrowRight",
          mac: "Alt-ArrowRight",
          run: wordAcrossLines(1, false),
          shift: wordAcrossLines(1, true),
        },
        { key: "ArrowLeft", run: cursorCharLeft, shift: selectCharLeft, preventDefault: true },
        { key: "ArrowRight", run: cursorCharRight, shift: selectCharRight, preventDefault: true },
      ]),
    ),
  ];
}
