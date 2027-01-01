interface Anchor {
  line: string;
  end: string | null;
  top: number;
  bottom: number;
}

interface AnchorRef {
  index: number;
  line: string;
  end: string | null;
}

export type ReadingPlace =
  | { beforeFirst: number }
  | { block: AnchorRef; fraction: number }
  | { before: AnchorRef; after: AnchorRef; fraction: number }
  | { afterLast: AnchorRef; offset: number };

/** The blocks of the document, measured from the top of its content. */
function anchors(dom: HTMLElement): Anchor[] {
  const base = dom.scrollTop - dom.getBoundingClientRect().top;
  return [...dom.querySelectorAll<HTMLElement>("[data-source-line]")]
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        line: el.getAttribute("data-source-line")!,
        end: el.getAttribute("data-source-end-line"),
        top: r.top + base,
        bottom: r.top + base + r.height,
        empty: r.height === 0 && r.width === 0,
      };
    })
    .filter((a) => !a.empty);
}

function anchorRef(list: Anchor[], index: number): AnchorRef {
  const { line, end } = list[index]!;
  return { index, line, end };
}

function findAnchor(list: Anchor[], target: AnchorRef): Anchor | undefined {
  const same = (a: Anchor | undefined) => a?.line === target.line && a.end === target.end;
  return same(list[target.index]) ? list[target.index] : list.find(same);
}

/**
 * Where the top of a preview is: either a share of the block spanning it, or a share of the gap
 * between two adjacent blocks. Blocks do not all change height by the same factor, so a share of the
 * total height drifts, and extrapolating past a block's bottom overshoots the next block.
 */
export function readingPlace(dom: HTMLElement): ReadingPlace | null {
  const y = dom.scrollTop;
  if (y <= 0) return null;
  const list = anchors(dom);
  let index = -1;
  for (const [i, a] of list.entries()) {
    if (a.top <= y && (index < 0 || a.top >= list[index]!.top)) index = i;
  }
  if (index < 0) return { beforeFirst: y };
  const a = list[index]!;
  if (y <= a.bottom) {
    const height = a.bottom - a.top;
    return { block: anchorRef(list, index), fraction: height > 0 ? (y - a.top) / height : 0 };
  }
  let next = -1;
  for (const [i, b] of list.entries()) {
    if (b.top > y && (next < 0 || b.top < list[next]!.top)) next = i;
  }
  if (next >= 0) {
    const gap = list[next]!.top - a.bottom;
    return {
      before: anchorRef(list, index),
      after: anchorRef(list, next),
      fraction: gap > 0 ? (y - a.bottom) / gap : 0,
    };
  }
  return { afterLast: anchorRef(list, index), offset: y - a.bottom };
}

export function restoreReadingPlace(dom: HTMLElement, place: ReadingPlace | null): void {
  if (!place) return;
  if ("beforeFirst" in place) {
    dom.scrollTop = place.beforeFirst;
    return;
  }
  const list = anchors(dom);
  if ("block" in place) {
    const a = findAnchor(list, place.block);
    if (a) dom.scrollTop = a.top + place.fraction * (a.bottom - a.top);
  } else if ("after" in place) {
    const a = findAnchor(list, place.before);
    const b = findAnchor(list, place.after);
    if (a && b) dom.scrollTop = a.bottom + place.fraction * Math.max(0, b.top - a.bottom);
    else if (b) dom.scrollTop = b.top;
    else if (a) dom.scrollTop = a.bottom;
  } else {
    const a = findAnchor(list, place.afterLast);
    if (a) dom.scrollTop = a.bottom + place.offset;
  }
}

/** Change how the document looks and stay at the same place in it. */
export function restyle(dom: HTMLElement, change: () => void): void {
  const place = readingPlace(dom);
  change();
  restoreReadingPlace(dom, place);
}
