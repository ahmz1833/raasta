import { syntaxTree } from "@codemirror/language";
import { EditorSelection, Facet, Prec, RangeSetBuilder, type EditorState, type Extension, type SelectionRange } from "@codemirror/state";
import {
  Decoration,
  Direction,
  EditorView,
  ViewPlugin,
  keymap,
  type BidiSpan,
  type Command,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode, Tree } from "@lezer/common";
import { detectLineDirection, findLtrIslands, hasRtl, type TextDirection, type TextRange } from "@raasta/core";
import { VERBATIM_BLOCKS } from "./language.js";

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

const ISOLATE_NODES = new Set([
  "InlineCode",
  "InlineMath",
  "URL",
  "Autolink",
  "JsxTag",
  "JsxExpression",
  "HTMLTag",
]);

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
  if (!deco) lineDecoCache.set(key, (deco = Decoration.line({ class: cls, attributes: { dir: info.dir } })));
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
      if (info.kind !== "code" && hasRtl(line.text)) {
        for (const r of lineIsolates(tree, line.text, line.from)) isolates.add(r.from, r.to, ltrIsolate);
      }
    }
    lastLine = last;
  }
  return { lines: lines.finish(), isolates: isolates.finish() };
}

const bidiPlugin = ViewPlugin.fromClass(
  class {
    decorations: BidiDecorations;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state) ||
        u.startState.facet(baseDirection) !== u.state.facet(baseDirection)
      ) {
        this.decorations = buildDecorations(u.view);
      }
    }
  },
);

function spanSide(span: BidiSpan, end: boolean, dir: Direction): number {
  return (span.dir === dir) === end ? span.to : span.from;
}

function spanForward(span: BidiSpan, forward: boolean, dir: Direction): boolean {
  return forward === (span.dir === dir);
}

/**
 * Single-character visual motion that fixes CodeMirror's asymmetric backward boundary
 * transition (`nextSpan.level + 1 < span.level`), which skips the outer boundary when
 * leaving an embedded run in the backward visual direction (e.g. ArrowRight across an
 * LTR isolate inside an RTL line).
 */
export function moveCharVisually(view: EditorView, range: SelectionRange, forward: boolean): SelectionRange {
  const next = view.moveByChar(range, forward);
  if (forward || next.bidiLevel == null) return next;
  const line = view.state.doc.lineAt(range.head);
  if (next.head < line.from || next.head > line.to) return next;
  const spans = view.bidiSpans(line);
  if (spans.length <= 1) return next;
  const dir = view.textDirectionAt(line.from);
  const index = next.head - line.from;
  const spanI = spans.findIndex((s) => s.level === next.bidiLevel && spanSide(s, false, dir) === index);
  if (spanI <= 0) return next;
  const span = spans[spanI]!;
  const prevSpan = spans[spanI - 1]!;
  if (prevSpan.level >= span.level) return next;
  return EditorSelection.cursor(
    spanSide(prevSpan, true, dir) + line.from,
    spanForward(prevSpan, false, dir) ? 1 : -1,
    prevSpan.level,
  );
}

function ltrAtCursor(view: EditorView): boolean {
  return view.textDirectionAt(view.state.selection.main.head) === Direction.LTR;
}

function cursorByChar(view: EditorView, forward: boolean): boolean {
  const sel = EditorSelection.create(
    view.state.selection.ranges.map((r) =>
      r.empty ? moveCharVisually(view, r, forward) : EditorSelection.cursor(forward ? r.to : r.from),
    ),
    view.state.selection.mainIndex,
  );
  if (sel.eq(view.state.selection, true)) return false;
  view.dispatch(view.state.update({ selection: sel, scrollIntoView: true, userEvent: "select" }));
  return true;
}

function selectByChar(view: EditorView, forward: boolean): boolean {
  const sel = EditorSelection.create(
    view.state.selection.ranges.map((r) => {
      const range = r.undirectional && r.head >= r.anchor !== forward ? EditorSelection.range(r.head, r.anchor) : r;
      const head = moveCharVisually(view, range, forward);
      return EditorSelection.range(range.anchor, head.head, head.goalColumn, head.bidiLevel ?? undefined, head.assoc);
    }),
    view.state.selection.mainIndex,
  );
  if (sel.eq(view.state.selection)) return false;
  view.dispatch(view.state.update({ selection: sel, scrollIntoView: true, userEvent: "select" }));
  return true;
}

const cursorCharLeft: Command = (view) => cursorByChar(view, !ltrAtCursor(view));
const cursorCharRight: Command = (view) => cursorByChar(view, ltrAtCursor(view));
const selectCharLeft: Command = (view) => selectByChar(view, !ltrAtCursor(view));
const selectCharRight: Command = (view) => selectByChar(view, ltrAtCursor(view));

/**
 * Per-line `dir` (so CodeMirror's bidi-aware cursor motion uses the right
 * paragraph direction) plus isolated LTR runs registered with
 * `bidiIsolatedRanges` so the editor's visual order matches what it renders.
 */
export function bidiExtension(): Extension {
  const isolates = (v: EditorView) => v.plugin(bidiPlugin)?.decorations.isolates ?? Decoration.none;
  return [
    EditorView.perLineTextDirection.of(true),
    bidiPlugin,
    EditorView.decorations.of((v) => v.plugin(bidiPlugin)?.decorations.lines ?? Decoration.none),
    // Outer decorations wrap syntax highlighting, so each isolate stays one DOM element.
    EditorView.outerDecorations.of(isolates),
    EditorView.bidiIsolatedRanges.of(isolates),
    Prec.high(
      keymap.of([
        { key: "ArrowLeft", run: cursorCharLeft, shift: selectCharLeft, preventDefault: true },
        { key: "ArrowRight", run: cursorCharRight, shift: selectCharRight, preventDefault: true },
      ]),
    ),
  ];
}
