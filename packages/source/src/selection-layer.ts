import { syntaxTree } from "@codemirror/language";
import type { SelectionRange } from "@codemirror/state";
import { Direction, EditorView, RectangleMarker, layer, type Rect } from "@codemirror/view";

const CLASS = "cm-selectionBackground";

/** iOS shows its own selection, which cannot be hidden. The same test as in CodeMirror. */
const isIOS =
  typeof navigator !== "undefined" &&
  /Apple Computer/.test(navigator.vendor) &&
  (/Mobile\/\w+/.test(navigator.userAgent) || navigator.maxTouchPoints > 2);

/** The client position of a layer's top left corner. */
export function layerOrigin(view: EditorView): { left: number; top: number } {
  const { scrollDOM, scaleX, scaleY } = view;
  const box = scrollDOM.getBoundingClientRect();
  const left = view.textDirection === Direction.LTR ? box.left : box.right - scrollDOM.clientWidth * scaleX;
  return { left: left - scrollDOM.scrollLeft * scaleX, top: box.top - scrollDOM.scrollTop * scaleY };
}

/** The boxes of the text between two positions of one line, as the browser placed them. */
function textRects(view: EditorView, from: number, to: number): Rect[] {
  const range = view.dom.ownerDocument.createRange();
  const start = view.domAtPos(from, 1);
  const end = view.domAtPos(to, -1);
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return [...range.getClientRects()].filter((r) => r.right > r.left);
}

/** Those in the same visual row as `at`. Joined, because overlapping backgrounds would look darker. */
function rowPieces(rects: Rect[], at: Rect): Rect[] {
  const middle = (at.top + at.bottom) / 2;
  const row = rects.filter((r) => r.top < middle && middle < r.bottom).sort((a, b) => a.left - b.left);
  const top = Math.min(at.top, ...row.map((r) => r.top));
  const bottom = Math.max(at.bottom, ...row.map((r) => r.bottom));
  const pieces: Rect[] = [];
  for (const { left, right } of row) {
    const last = pieces[pieces.length - 1];
    if (last && left <= last.right + 1) pieces[pieces.length - 1] = { ...last, right: Math.max(last.right, right) };
    else pieces.push({ left, right, top, bottom });
  }
  return pieces;
}

/** Where the text of a line can start and end. */
function lineSides(view: EditorView, pos: number): { left: number; right: number } {
  const { node } = view.domAtPos(pos);
  const line = (node instanceof Element ? node : node.parentElement)?.closest(".cm-line") ?? view.contentDOM;
  const box = line.getBoundingClientRect();
  const style = getComputedStyle(line);
  return {
    left: box.left + parseFloat(style.paddingLeft) * view.scaleX,
    right: box.right - parseFloat(style.paddingRight) * view.scaleX,
  };
}

/** The space beside a row's text, on the side where the selection goes on to another row. */
function rowMargin(view: EditorView, pos: number, at: Rect, side: "start" | "end"): Rect {
  const line = view.state.doc.lineAt(pos);
  const { left, right } = lineSides(view, pos);
  const row = rowPieces(textRects(view, line.from, line.to), at);
  const { top, bottom } = row[0] ?? at;
  const onRight = (view.textDirectionAt(line.from) === Direction.LTR) === (side === "end");
  return onRight
    ? { left: (row[row.length - 1] ?? at).right, right, top, bottom }
    : { left, right: (row[0] ?? at).left, top, bottom };
}

function selectionRects(view: EditorView, range: SelectionRange): Rect[] | null {
  const from = Math.max(range.from, view.viewport.from);
  const to = Math.min(range.to, view.viewport.to);
  if (from >= to) return [];
  const { doc } = view.state;
  const start = view.coordsAtPos(from, 1);
  const end = view.coordsAtPos(to, -1);
  if (!start || !end) return null;
  const startLine = doc.lineAt(from);
  const endLine = doc.lineAt(to);
  const oneLine = startLine.from === endLine.from;
  const first = textRects(view, from, oneLine ? to : startLine.to);
  if (oneLine && start.top < end.bottom && end.top < start.bottom) return rowPieces(first, start);

  const top = [...rowPieces(first, start), rowMargin(view, from, start, "end")];
  const bottom = [
    ...rowPieces(oneLine ? first : textRects(view, endLine.from, to), end),
    rowMargin(view, to, end, "start"),
  ];
  const between: Rect = {
    ...lineSides(view, from),
    top: Math.max(...top.map((r) => r.bottom)),
    bottom: Math.min(...bottom.map((r) => r.top)),
  };
  return [...top, between, ...bottom];
}

/**
 * Draws the selection where the browser placed the selected text. CodeMirror takes the text at a
 * wrapped row's left and right edges for the row's first and last, which mixed directions break.
 */
export const selectionLayer = layer({
  above: false,
  class: "rst-selection-layer",
  mount: (dom) => dom.classList.add("cm-selectionLayer"),
  update: (update) =>
    update.docChanged ||
    update.selectionSet ||
    update.viewportChanged ||
    syntaxTree(update.startState) !== syntaxTree(update.state),
  markers(view) {
    const { main, ranges } = view.state.selection;
    const origin = layerOrigin(view);
    return ranges.flatMap((range) => {
      if (range.empty || (isIOS && range === main)) return [];
      const rects = selectionRects(view, range);
      if (!rects) return RectangleMarker.forRange(view, CLASS, range);
      return rects
        .filter((r) => r.right > r.left && r.bottom > r.top)
        .map(
          (r) =>
            new RectangleMarker(CLASS, r.left - origin.left, r.top - origin.top, r.right - r.left, r.bottom - r.top),
        );
    });
  },
});
