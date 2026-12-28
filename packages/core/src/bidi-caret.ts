import type { TextDirection } from "./types.js";
import type { AttachedSymbols, TextRange } from "./bidi.js";

/** A single visual BiDi run inside a line (ordered left-to-right by `resolveBidiRuns`). */
export interface BidiRun {
  from: number;
  to: number;
  level: number;
  dir: TextDirection;
}

export interface BidiIsolate extends TextRange {
  dir?: TextDirection;
}

/**
 * Side of the caret bar on which typed text appears at an opposite-direction seam:
 * - `"left"`: attached to the run on the visual left of the seam.
 * - `"right"`: attached to the run on the visual right of the seam.
 *
 * The side says nothing about growth: that is the attached run's `dir`, so the
 * same side points either way depending on which run it belongs to.
 */
export type CaretBoundaryFlag = "left" | "right";

export type ParagraphEdge = "start" | "end";

export interface VisualCaretStop {
  /** UTF-16 offset within the line (`0..text.length`). */
  offset: number;
  /** Logical character affinity: `-1` attaches before `offset`, `+1` attaches after `offset`. */
  assoc: -1 | 1;
  /** UAX #9 embedding level of the owning run. */
  level: number;
  /** Reading direction of the owning run. */
  dir: TextDirection;
  /** Non-null only on visual seams between runs whose adjacent edges have distinct logical offsets. */
  boundaryFlag: CaretBoundaryFlag | null;
  /** Index of the owning run in left-to-right visual order (`-1` for a paragraph edge). */
  runIndex: number;
  /**
   * Set on the stop outside an outermost run that does not end at the paragraph's own
   * logical edge (e.g. an English word opening a Persian line). It belongs to the
   * paragraph instead of that run: `"start"` is `(0, -1)`, `"end"` is `(length, +1)`.
   */
  edge: ParagraphEdge | null;
}

const enum BidiType {
  L = 0,
  R = 1,
  AL = 2,
  EN = 3,
  ES = 4,
  ET = 5,
  AN = 6,
  CS = 7,
  NSM = 8,
  BN = 9,
  WS = 10,
  ON = 11,
}

const LETTER_RE = /\p{L}|\p{Nl}/u;
const MARK_RE = /\p{Mn}|\p{Me}/u;
const GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

const OPEN_BRACKETS: Record<number, number> = {
  0x0028: 0x0029, // ( )
  0x005b: 0x005d, // [ ]
  0x007b: 0x007d, // { }
  0x00ab: 0x00bb, // « »
};

const CLOSE_BRACKETS = new Set<number>([0x0029, 0x005d, 0x007d, 0x00bb]);

function bidiTypeOf(cp: number): BidiType {
  if (cp === 0x200e) return BidiType.L; // LRM
  if (cp === 0x200f) return BidiType.R; // RLM
  if (cp === 0x061c) return BidiType.AL; // ALM
  if (cp === 0x200c || cp === 0x200d || cp === 0x200b || cp === 0x00ad || cp === 0xfeff) {
    return BidiType.BN;
  }
  if (cp === 0x20 || cp === 0x09 || (cp >= 0x2000 && cp <= 0x200a) || cp === 0x205f || cp === 0x3000) {
    return BidiType.WS;
  }
  if ((cp >= 0x30 && cp <= 0x39) || (cp >= 0x06f0 && cp <= 0x06f9)) {
    return BidiType.EN;
  }
  if ((cp >= 0x0660 && cp <= 0x0669) || cp === 0x066b || cp === 0x066c) {
    return BidiType.AN;
  }
  if (cp === 0x2b || cp === 0x2d || cp === 0x2212) return BidiType.ES;
  if (
    cp === 0x23 ||
    cp === 0x24 ||
    cp === 0x25 ||
    cp === 0xb0 ||
    cp === 0xb1 ||
    cp === 0xa2 ||
    cp === 0xa3 ||
    cp === 0xa4 ||
    cp === 0xa5 ||
    cp === 0x066a ||
    cp === 0x0609 ||
    cp === 0x060a ||
    cp === 0x20ac ||
    cp === 0xfdfc
  ) {
    return BidiType.ET;
  }
  if (cp === 0x2c || cp === 0x2e || cp === 0x2f || cp === 0x3a || cp === 0xa0 || cp === 0x060c || cp === 0x202f) {
    return BidiType.CS;
  }
  if (cp >= 0x41 && cp <= 0x5a) return BidiType.L;
  if (cp >= 0x61 && cp <= 0x7a) return BidiType.L;
  if (cp < 0x80) return BidiType.ON;

  // Combining marks (NSM)
  if (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x0591 && cp <= 0x05bd) ||
    cp === 0x05bf ||
    cp === 0x05c1 ||
    cp === 0x05c2 ||
    cp === 0x05c4 ||
    cp === 0x05c5 ||
    cp === 0x05c7 ||
    (cp >= 0x064b && cp <= 0x065f) ||
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06ed && cp !== 0x06e5 && cp !== 0x06e6) ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  ) {
    return BidiType.NSM;
  }

  // Hebrew & other strong R scripts
  if (
    (cp >= 0x0590 && cp <= 0x05ff) ||
    (cp >= 0x07c0 && cp <= 0x089f) ||
    (cp >= 0xfb1d && cp <= 0xfb4f) ||
    (cp >= 0x10800 && cp <= 0x10fff) ||
    (cp >= 0x1e800 && cp <= 0x1efff)
  ) {
    return BidiType.R;
  }

  // Arabic script (AL)
  if (
    (cp >= 0x0600 && cp <= 0x07bf) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfefe)
  ) {
    // Arabic punctuation/symbols that are ON per UAX #9.
    if (
      cp === 0x060d ||
      cp === 0x061b ||
      cp === 0x061f ||
      cp === 0x066d ||
      cp === 0x06d4 ||
      cp === 0x06dd ||
      cp === 0x06de ||
      cp === 0x06e9
    ) {
      return BidiType.ON;
    }
    return BidiType.AL;
  }

  const ch = String.fromCodePoint(cp);
  if (MARK_RE.test(ch)) return BidiType.NSM;
  if (LETTER_RE.test(ch)) return BidiType.L;
  return BidiType.ON;
}

function isNeutral(t: BidiType): boolean {
  return (
    t === BidiType.WS ||
    t === BidiType.ON ||
    t === BidiType.ES ||
    t === BidiType.ET ||
    t === BidiType.CS ||
    t === BidiType.BN
  );
}

function strongForN(t: BidiType): BidiType.L | BidiType.R | null {
  if (t === BidiType.L) return BidiType.L;
  if (t === BidiType.R || t === BidiType.AL || t === BidiType.EN || t === BidiType.AN) return BidiType.R;
  return null;
}

/**
 * Resolve UAX #9 embedding levels for a single isolating run sequence (no nested isolates).
 * `units` has one entry per logical unit (UTF-16 index or isolate placeholder).
 */
function resolveSequenceLevels(
  types: BidiType[],
  codePoints: number[],
  baseLevel: number,
  origTypes: BidiType[],
): number[] {
  const n = types.length;
  const embStrong: BidiType.L | BidiType.R = (baseLevel & 1) === 1 ? BidiType.R : BidiType.L;

  // W1: Examine each nonspacing mark (NSM) and boundary neutral (BN).
  let prev: BidiType = embStrong;
  for (let i = 0; i < n; i++) {
    const t = types[i]!;
    if (t === BidiType.NSM || t === BidiType.BN) {
      types[i] = prev;
    } else {
      prev = t;
    }
  }

  // W2: Change EN to AN when the previous strong type is AL.
  let lastStrong: BidiType = embStrong;
  for (let i = 0; i < n; i++) {
    const t = types[i]!;
    if (t === BidiType.L || t === BidiType.R || t === BidiType.AL) lastStrong = t;
    else if (t === BidiType.EN && lastStrong === BidiType.AL) types[i] = BidiType.AN;
  }

  // W3: Change all ALs to R.
  for (let i = 0; i < n; i++) {
    if (types[i] === BidiType.AL) types[i] = BidiType.R;
  }

  // W4: A single ES between two ENs changes to EN; a single CS between two ENs/ANs changes to that type.
  for (let i = 1; i < n - 1; i++) {
    const t = types[i]!;
    if (t === BidiType.ES && types[i - 1] === BidiType.EN && types[i + 1] === BidiType.EN) {
      types[i] = BidiType.EN;
    } else if (t === BidiType.CS) {
      if (types[i - 1] === BidiType.EN && types[i + 1] === BidiType.EN) types[i] = BidiType.EN;
      else if (types[i - 1] === BidiType.AN && types[i + 1] === BidiType.AN) types[i] = BidiType.AN;
    }
  }

  // W5: A sequence of ETs adjacent to EN changes to EN.
  for (let i = 0; i < n; i++) {
    if (types[i] !== BidiType.ET) continue;
    let end = i + 1;
    while (end < n && types[end] === BidiType.ET) end++;
    if ((i > 0 && types[i - 1] === BidiType.EN) || (end < n && types[end] === BidiType.EN)) {
      for (let j = i; j < end; j++) types[j] = BidiType.EN;
    }
    i = end - 1;
  }

  // W6: Otherwise, separators and terminators change to ON.
  for (let i = 0; i < n; i++) {
    const t = types[i]!;
    if (t === BidiType.ES || t === BidiType.ET || t === BidiType.CS) types[i] = BidiType.ON;
  }

  // W7: Change EN to L if previous strong type is L.
  lastStrong = embStrong;
  for (let i = 0; i < n; i++) {
    const t = types[i]!;
    if (t === BidiType.L || t === BidiType.R) lastStrong = t;
    else if (t === BidiType.EN && lastStrong === BidiType.L) types[i] = BidiType.L;
  }

  // N0: Paired bracket resolution.
  const stack: Array<{ index: number; close: number }> = [];
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    if (types[i] !== BidiType.ON) continue;
    const cp = codePoints[i]!;
    const close = OPEN_BRACKETS[cp];
    if (close !== undefined) {
      if (stack.length < 63) stack.push({ index: i, close });
    } else if (CLOSE_BRACKETS.has(cp)) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s]!.close === cp) {
          pairs.push([stack[s]!.index, i]);
          stack.length = s;
          break;
        }
      }
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  for (const [openIdx, closeIdx] of pairs) {
    let foundEmb = false;
    let foundOpp = false;
    const oppStrong = embStrong === BidiType.L ? BidiType.R : BidiType.L;
    for (let j = openIdx + 1; j < closeIdx; j++) {
      const s = strongForN(types[j]!);
      if (s === embStrong) {
        foundEmb = true;
        break;
      }
      if (s === oppStrong) foundOpp = true;
    }
    if (foundEmb) {
      types[openIdx] = embStrong;
      types[closeIdx] = embStrong;
    } else if (foundOpp) {
      let context: BidiType.L | BidiType.R = embStrong;
      for (let j = openIdx - 1; j >= 0; j--) {
        const s = strongForN(types[j]!);
        if (s !== null) {
          context = s;
          break;
        }
      }
      types[openIdx] = context;
      types[closeIdx] = context;
    }
  }

  // N1 & N2: Resolve sequences of neutrals.
  for (let i = 0; i < n; i++) {
    if (!isNeutral(types[i]!)) continue;
    let end = i + 1;
    while (end < n && isNeutral(types[end]!)) end++;
    const before = i > 0 ? (strongForN(types[i - 1]!) ?? embStrong) : embStrong;
    const after = end < n ? (strongForN(types[end]!) ?? embStrong) : embStrong;
    const resolved = before === after ? before : embStrong;
    for (let j = i; j < end; j++) types[j] = resolved;
    i = end - 1;
  }

  // I1 & I2: Assign implicit levels.
  const levels = new Array<number>(n);
  const odd = (baseLevel & 1) === 1;
  for (let i = 0; i < n; i++) {
    const t = types[i]!;
    if (!odd) {
      if (t === BidiType.R) levels[i] = baseLevel + 1;
      else if (t === BidiType.AN || t === BidiType.EN) levels[i] = baseLevel + 2;
      else levels[i] = baseLevel;
    } else {
      if (t === BidiType.L || t === BidiType.EN || t === BidiType.AN) levels[i] = baseLevel + 1;
      else levels[i] = baseLevel;
    }
  }

  // L1 (clause 4): Reset trailing whitespace to paragraph base level.
  for (let i = n - 1; i >= 0; i--) {
    if (origTypes[i] === BidiType.WS || origTypes[i] === BidiType.BN) levels[i] = baseLevel;
    else break;
  }

  return levels;
}

function normalizeIsolates(length: number, isolates?: ReadonlyArray<BidiIsolate>): BidiIsolate[] {
  if (!isolates?.length) return [];
  const sorted = isolates
    .map((r) => ({ from: Math.max(0, r.from), to: Math.min(length, r.to), dir: r.dir ?? ("ltr" as TextDirection) }))
    .filter((r) => r.to > r.from)
    .sort((a, b) => a.from - b.from || b.to - a.to);
  const out: BidiIsolate[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.from < last.to) {
      if (r.to > last.to) last.to = r.to;
    } else {
      out.push(r);
    }
  }
  return out;
}

function reorderByLevels(runs: BidiRun[]): BidiRun[] {
  if (runs.length <= 1) return runs;
  let maxLevel = 0;
  let minOdd = Infinity;
  for (const r of runs) {
    if (r.level > maxLevel) maxLevel = r.level;
    if ((r.level & 1) === 1 && r.level < minOdd) minOdd = r.level;
  }
  if (!Number.isFinite(minOdd)) return runs;
  const out = runs.slice();
  for (let level = maxLevel; level >= minOdd; level--) {
    let i = 0;
    while (i < out.length) {
      if (out[i]!.level >= level) {
        let j = i + 1;
        while (j < out.length && out[j]!.level >= level) j++;
        for (let a = i, b = j - 1; a < b; a++, b--) {
          const tmp = out[a]!;
          out[a] = out[b]!;
          out[b] = tmp;
        }
        i = j;
      } else {
        i++;
      }
    }
  }
  return out;
}

function resolveSectionRaw(
  text: string,
  from: number,
  to: number,
  baseLevel: number,
  isolates: BidiIsolate[],
  attached: ReadonlyArray<TextDirection | undefined>,
): BidiRun[] {
  if (from >= to) return [];

  interface Unit {
    from: number;
    to: number;
    isolate?: BidiIsolate;
  }

  const units: Unit[] = [];
  const types: BidiType[] = [];
  const origTypes: BidiType[] = [];
  const codePoints: number[] = [];

  let isoIdx = 0;
  while (isoIdx < isolates.length && isolates[isoIdx]!.to <= from) isoIdx++;

  let pos = from;
  while (pos < to) {
    const iso = isolates[isoIdx];
    if (iso && iso.from === pos && iso.to <= to) {
      units.push({ from: iso.from, to: iso.to, isolate: iso });
      types.push(BidiType.ON);
      origTypes.push(BidiType.ON);
      codePoints.push(0xfffc);
      pos = iso.to;
      isoIdx++;
      continue;
    }
    const cp = text.codePointAt(pos)!;
    const len = cp > 0xffff ? 2 : 1;
    let t = bidiTypeOf(cp);
    if (attached[pos] && isNeutral(t)) t = attached[pos] === "rtl" ? BidiType.R : BidiType.L;
    units.push({ from: pos, to: pos + len });
    types.push(t);
    origTypes.push(t);
    codePoints.push(cp);
    pos += len;
  }

  const levels = resolveSequenceLevels(types, codePoints, baseLevel, origTypes);
  const rawRuns: BidiRun[] = [];

  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const lvl = levels[i]!;
    if (u.isolate) {
      const isoDir = u.isolate.dir ?? "ltr";
      const isoBase = isoDir === "rtl" ? (lvl % 2 === 1 ? lvl : lvl + 1) : lvl % 2 === 0 ? lvl : lvl + 1;
      const inner = resolveSectionRaw(text, u.from, u.to, isoBase, [], attached);
      for (const r of inner) rawRuns.push(r);
      continue;
    }
    const dir: TextDirection = (lvl & 1) === 1 ? "rtl" : "ltr";
    const last = rawRuns[rawRuns.length - 1];
    if (last && last.level === lvl && last.to === u.from) {
      last.to = u.to;
    } else {
      rawRuns.push({ from: u.from, to: u.to, level: lvl, dir });
    }
  }

  return rawRuns;
}

/**
 * Resolve a single line into visual BiDi runs ordered strictly **left to right**.
 * Optional `isolates` model CSS `unicode-bidi: isolate` spans (inline code, URLs,
 * math/JSX atoms) so visual order matches rendered DOM and CodeMirror `bidiIsolatedRanges`.
 * `attached` symbols (see `findAttachedSymbols`) take the direction of their word.
 */
export function resolveBidiRuns(
  text: string,
  baseDir: TextDirection,
  isolates?: ReadonlyArray<BidiIsolate>,
  attached: ReadonlyArray<AttachedSymbols> = [],
): BidiRun[] {
  const baseLevel = baseDir === "rtl" ? 1 : 0;
  if (!text.length) return [{ from: 0, to: 0, level: baseLevel, dir: baseDir }];
  const normIsolates = normalizeIsolates(text.length, isolates);
  const symbolDirs: TextDirection[] = [];
  for (const r of attached) for (let i = Math.max(r.from, 0); i < r.to; i++) symbolDirs[i] = r.dir;
  return reorderByLevels(resolveSectionRaw(text, 0, text.length, baseLevel, normIsolates, symbolDirs));
}

/** Grapheme cluster boundaries inside `text.slice(from, to)`, returning `[from, ..., to]`. */
function graphemeBoundaries(text: string, from: number, to: number): number[] {
  const bounds: number[] = [from];
  if (from >= to) return bounds;
  if (GRAPHEME_SEGMENTER) {
    for (const seg of GRAPHEME_SEGMENTER.segment(text.slice(from, to))) {
      const end = from + seg.index + seg.segment.length;
      if (end > bounds[bounds.length - 1]!) bounds.push(end);
    }
    if (bounds[bounds.length - 1] !== to) bounds.push(to);
    return bounds;
  }
  let pos = from;
  while (pos < to) {
    const cp = text.codePointAt(pos)!;
    pos += cp > 0xffff ? 2 : 1;
    bounds.push(Math.min(pos, to));
  }
  return bounds;
}

/**
 * Coalesce adjacent visual runs that share the same direction and are logically
 * contiguous in visual order (e.g., an LTR isolate inside an LTR paragraph) so no
 * spurious double stop is emitted where visual motion is continuous.
 */
function coalesceContinuousRuns(runs: ReadonlyArray<BidiRun>): BidiRun[] {
  const out: BidiRun[] = [];
  for (const r of runs) {
    if (r.to <= r.from) continue;
    const prev = out[out.length - 1];
    if (prev && prev.dir === r.dir) {
      if (prev.dir === "ltr" && prev.to === r.from) {
        prev.to = r.to;
        prev.level = Math.min(prev.level, r.level);
        continue;
      }
      if (prev.dir === "rtl" && prev.from === r.to) {
        prev.from = r.from;
        prev.level = Math.min(prev.level, r.level);
        continue;
      }
    }
    out.push({ ...r });
  }
  return out;
}

/**
 * Build the complete left-to-right visual caret stop sequence for a line.
 *
 * At every seam between adjacent visual runs whose meeting edges have distinct
 * logical offsets (always true for RTL ↔ LTR seams), two distinct stops are emitted:
 * - left-attached stop (`boundaryFlag: "left"`) attached to the left run;
 * - right-attached stop (`boundaryFlag: "right"`) attached to the right run.
 *
 * The paragraph's own edges take part as empty runs in `baseDir`: when the outermost run
 * does not end at logical `0`/`length`, a stop with `edge` set is added outside it. The
 * outermost stops are therefore always the logical start and end of the line.
 *
 * Every stop in the returned array has a unique `(offset, assoc)` pair.
 */
export function buildVisualCaretStops(
  text: string,
  visualLtrRuns: ReadonlyArray<BidiRun>,
  baseDir: TextDirection = "ltr",
): VisualCaretStop[] {
  const runs = coalesceContinuousRuns(visualLtrRuns);
  if (!runs.length) {
    const level = baseDir === "rtl" ? 1 : 0;
    return [{ offset: 0, assoc: 1, level, dir: baseDir, boundaryFlag: null, runIndex: 0, edge: null }];
  }

  const stops: VisualCaretStop[] = [];
  for (let runIndex = 0; runIndex < runs.length; runIndex++) {
    const run = runs[runIndex]!;
    const bounds = graphemeBoundaries(text, run.from, run.to);
    const runStops: VisualCaretStop[] = [];
    if (run.dir === "ltr") {
      // Left-to-right visual order: from (+1), interior (-1), ..., to (-1)
      runStops.push({
        offset: bounds[0]!,
        assoc: 1,
        level: run.level,
        dir: "ltr",
        boundaryFlag: null,
        runIndex,
        edge: null,
      });
      for (let i = 1; i < bounds.length; i++) {
        runStops.push({
          offset: bounds[i]!,
          assoc: -1,
          level: run.level,
          dir: "ltr",
          boundaryFlag: null,
          runIndex,
          edge: null,
        });
      }
    } else {
      // RTL run viewed left-to-right: to (-1), interior (-1), ..., from (+1)
      for (let i = bounds.length - 1; i >= 1; i--) {
        runStops.push({
          offset: bounds[i]!,
          assoc: -1,
          level: run.level,
          dir: "rtl",
          boundaryFlag: null,
          runIndex,
          edge: null,
        });
      }
      runStops.push({
        offset: bounds[0]!,
        assoc: 1,
        level: run.level,
        dir: "rtl",
        boundaryFlag: null,
        runIndex,
        edge: null,
      });
    }

    if (stops.length > 0) {
      const leftStop = stops[stops.length - 1]!;
      const rightStop = runStops[0]!;
      if (leftStop.offset !== rightStop.offset) {
        leftStop.boundaryFlag = "left";
        rightStop.boundaryFlag = "right";
      } else {
        // Same logical offset (contiguous boundary): collapse into one plain stop.
        runStops.shift();
      }
    }
    for (const s of runStops) stops.push(s);
  }

  const level = baseDir === "rtl" ? 1 : 0;
  const edgeStop = (edge: ParagraphEdge, side: CaretBoundaryFlag): VisualCaretStop => ({
    offset: edge === "start" ? 0 : text.length,
    assoc: edge === "start" ? -1 : 1,
    level,
    dir: baseDir,
    boundaryFlag: side,
    runIndex: -1,
    edge,
  });
  const leftEdge = edgeStop(baseDir === "ltr" ? "start" : "end", "left");
  const rightEdge = edgeStop(baseDir === "ltr" ? "end" : "start", "right");
  const leftmost = stops[0]!;
  const rightmost = stops[stops.length - 1]!;
  if (leftmost.offset !== leftEdge.offset) {
    leftmost.boundaryFlag = "right";
    stops.unshift(leftEdge);
  }
  if (rightmost.offset !== rightEdge.offset) {
    rightmost.boundaryFlag = "left";
    stops.push(rightEdge);
  }
  return stops;
}

/** Stop at the logical start/end of the line, which is always one of its two visual edges. */
export function paragraphEdgeStop(
  stops: ReadonlyArray<VisualCaretStop>,
  baseDir: TextDirection,
  edge: ParagraphEdge,
): VisualCaretStop {
  return (edge === "start") === (baseDir === "ltr") ? stops[0]! : stops[stops.length - 1]!;
}

/**
 * Find the visual stop index for `(offset, assoc)`.
 * When `offset` appears twice (at two different seams, with `assoc = -1` and `assoc = +1`),
 * `assoc` disambiguates uniquely; `preferredLevel` or `preferredDir` breaks ties when `assoc === 0`.
 */
export function findVisualCaretStopIndex(
  stops: ReadonlyArray<VisualCaretStop>,
  offset: number,
  assoc: -1 | 0 | 1 = 0,
  preferredLevel?: number | null,
  preferredDir?: TextDirection | null,
): number {
  const matches: number[] = [];
  for (let i = 0; i < stops.length; i++) {
    if (stops[i]!.offset === offset) matches.push(i);
  }
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1) {
    if (assoc !== 0) {
      const want: -1 | 1 = assoc < 0 ? -1 : 1;
      const exact = matches.find((i) => stops[i]!.assoc === want);
      if (exact !== undefined) return exact;
    }
    if (preferredDir != null) {
      const byDir = matches.find((i) => stops[i]!.dir === preferredDir);
      if (byDir !== undefined) return byDir;
    }
    if (preferredLevel != null) {
      const byLevel = matches.find((i) => stops[i]!.level === preferredLevel);
      if (byLevel !== undefined) return byLevel;
    }
    // Programmatic selections of a line's start/end mean the paragraph edge, not the run beside it.
    const edge = matches.find((i) => stops[i]!.edge !== null);
    if (edge !== undefined) return edge;
    // Unspecified assoc at a split boundary: attach backward (to preceding char) when possible.
    const back = matches.find((i) => stops[i]!.assoc === -1);
    return back ?? matches[0]!;
  }
  // Offset landed mid-grapheme: snap to the nearest valid stop by logical distance.
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const d = Math.abs(stops[i]!.offset - offset);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/**
 * Step one visual position left (`visualDelta = -1`) or right (`visualDelta = +1`).
 * Returns `null` when already at the visual edge of the line (caller may step to an adjacent line/block).
 */
export function stepVisualCaret(
  stops: ReadonlyArray<VisualCaretStop>,
  offset: number,
  assoc: -1 | 0 | 1,
  visualDelta: -1 | 1,
  preferredLevel?: number | null,
): VisualCaretStop | null {
  if (!stops.length) return null;
  const idx = findVisualCaretStopIndex(stops, offset, assoc, preferredLevel);
  const next = idx + visualDelta;
  if (next < 0 || next >= stops.length) return null;
  return stops[next]!;
}

const WORD_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "word" })
    : null;

/** Word number of every UTF-16 unit, or `-1` between words. Each inline atom (`\uFFFC`) is a word. */
function wordIndex(text: string): number[] {
  const out = new Array<number>(text.length).fill(-1);
  const words = WORD_SEGMENTER
    ? [...WORD_SEGMENTER.segment(text)].filter((s) => s.isWordLike).map((s) => [s.index, s.segment.length] as const)
    : [...text.matchAll(/[\p{L}\p{M}\p{N}_\u200c]+/gu)].map((m) => [m.index, m[0].length] as const);
  words.forEach(([from, length], i) => out.fill(i, from, from + length));
  for (let i = 0; i < text.length; i++) if (text[i] === "\ufffc") out[i] = words.length + i;
  return out;
}

export interface VisualWordLine {
  text: string;
  /** The line's runs from `resolveBidiRuns`. */
  runs: ReadonlyArray<BidiRun>;
  baseDir: TextDirection;
  /** Whether two characters, by offset, are drawn on one row. Leave out when the line does not wrap. */
  sameRow?: (a: number, b: number) => boolean;
  /** Word number per UTF-16 unit, negative between words. Defaults to Unicode word boundaries. */
  words?: ReadonlyArray<number>;
}

/** Offsets of the row around character `at`. Rows break in reading order, whatever is drawn where. */
function rowAround({ text, sameRow }: VisualWordLine, at: number): TextRange {
  if (!sameRow || !text) return { from: 0, to: text.length };
  const edge = (inside: number, outside: number) => {
    while (Math.abs(outside - inside) > 1) {
      const probe = (inside + outside) >> 1;
      if (sameRow(at, probe)) inside = probe;
      else outside = probe;
    }
    return inside;
  };
  return { from: edge(at, -1), to: edge(at, text.length) + 1 };
}

/** Caret stops of one row. Each row is laid out on its own, and only the line's real ends are paragraph edges. */
function rowStops({ text, runs, baseDir }: VisualWordLine, row: TextRange): VisualCaretStop[] {
  const inRow = runs
    .map((r) => ({ ...r, from: Math.max(r.from, row.from) - row.from, to: Math.min(r.to, row.to) - row.from }))
    .filter((r) => r.to > r.from)
    .sort((a, b) => a.from - b.from);
  return buildVisualCaretStops(text.slice(row.from, row.to), reorderByLevels(inRow), baseDir)
    .map((s) => ({ ...s, offset: s.offset + row.from }))
    .filter((s) => !s.edge || s.offset === (s.edge === "start" ? 0 : text.length));
}

/** Whether the run that ends at `offset` borders one of the other direction there. */
function endsAtSeam(lineStops: ReadonlyArray<VisualCaretStop>, offset: number): boolean {
  return lineStops.some((s) => s.offset === offset && s.assoc === -1 && s.boundaryFlag !== null);
}

/**
 * `stepVisualCaret` for a line that may wrap: at the end of a row it goes on to the next one.
 * `at.assoc` tells which row a place between two rows is on. Returns `null` at the visual edge
 * of the line.
 */
export function stepVisualRowCaret(
  line: Omit<VisualWordLine, "words">,
  at: { offset: number; assoc: -1 | 0 | 1; level?: number | null },
  visualDelta: -1 | 1,
): VisualCaretStop | null {
  const { text, runs, baseDir } = line;
  const lineStops = buildVisualCaretStops(text, runs, baseDir);
  if (!line.sameRow) return stepVisualCaret(lineStops, at.offset, at.assoc, visualDelta, at.level);
  const forward = (visualDelta === 1) === (baseDir === "ltr");
  let row = rowAround(line, Math.max(0, Math.min(text.length - 1, at.assoc === -1 ? at.offset - 1 : at.offset)));
  let stops = rowStops(line, row);
  let i = findVisualCaretStopIndex(stops, at.offset, at.assoc, at.level) + visualDelta;
  for (;;) {
    for (; i >= 0 && i < stops.length; i += visualDelta) {
      const { offset } = stops[i]!;
      // The end of a row is the start of the next one, unless the direction changes between them.
      const repeated = offset === at.offset || (offset === row.to && offset < text.length);
      if (!repeated || endsAtSeam(lineStops, offset)) return stops[i]!;
    }
    if (forward ? row.to === text.length : row.from === 0) return null;
    row = rowAround(line, forward ? row.to : row.from - 1);
    stops = rowStops(line, row);
    i = visualDelta === 1 ? 0 : stops.length - 1;
  }
}

/**
 * Move left or right to the far side of the next word on the screen, going on to the next row
 * at the end of one. A word also ends where the direction changes. Returns `null` at the visual
 * edge of the line.
 *
 * With `extend`, leaving a run of the other direction lands on the paragraph's side of its edge:
 * the same place on the screen, but a selection up to there includes the whole run.
 */
export function stepVisualWord(
  line: VisualWordLine,
  at: Pick<VisualCaretStop, "offset" | "assoc"> & { level?: number | null },
  visualDelta: -1 | 1,
  extend = false,
): VisualCaretStop | null {
  const { text, baseDir } = line;
  const words = line.words ?? wordIndex(text);
  const forward = (visualDelta === 1) === (baseDir === "ltr");
  const ahead = visualDelta === 1 ? "left" : "right";
  const baseLevel = baseDir === "rtl" ? 1 : 0;
  const lineStops = buildVisualCaretStops(text, line.runs, baseDir);
  // A run inside text of the other direction can be crossed towards the end of its row. That place
  // is drawn on the next row, so a caret put there would loop or skip words.
  const isBelow = ({ offset, assoc }: VisualCaretStop) =>
    offset === row.to &&
    lineStops.some(
      (s) =>
        s.offset === offset &&
        s.assoc === assoc &&
        !s.boundaryFlag &&
        s.level !== baseLevel &&
        (s.dir === "ltr") === (visualDelta === 1),
    );
  let { assoc } = at;
  let row = rowAround(line, Math.max(0, Math.min(text.length - 1, assoc === -1 ? at.offset - 1 : at.offset)));
  if (row.to === at.offset && row.to < text.length && !endsAtSeam(lineStops, row.to)) {
    // A place between two rows is drawn at the start of the second one.
    assoc = 1;
    row = rowAround(line, at.offset);
  }
  let stops = rowStops(line, row);
  let i = findVisualCaretStopIndex(stops, at.offset, assoc, at.level);
  for (;;) {
    let word = -1;
    for (let next = i + visualDelta; next >= 0 && next < stops.length; i = next, next += visualDelta) {
      const [a, b] = [stops[i]!, stops[next]!];
      // Both stops of a seam are at one place on the screen, so nothing is crossed between them.
      if (a.boundaryFlag === ahead && b.boundaryFlag && a.boundaryFlag !== b.boundaryFlag) {
        if (word >= 0 && !b.edge)
          return isBelow(a) || (extend && b.level === baseLevel) ? b : a;
        continue;
      }
      const crossed = words[Math.min(a.offset, b.offset)]!;
      if (word >= 0 && crossed !== word) return a;
      word = crossed;
    }
    const last = forward ? row.to === text.length : row.from === 0;
    if (last) {
      const edge = paragraphEdgeStop(lineStops, baseDir, forward ? "end" : "start");
      return edge.offset === at.offset && edge.assoc === at.assoc ? null : edge;
    }
    const below = isBelow(stops[i]!);
    const stop = below ? stops[i - visualDelta]! : stops[i]!;
    if (word >= 0 && !(below && stop.offset === at.offset)) return stop;
    row = rowAround(line, forward ? row.to : row.from - 1);
    stops = rowStops(line, row);
    i = visualDelta === 1 ? 0 : stops.length - 1;
  }
}

/** Lookup the active stop and its boundary flag at `(offset, assoc)`. */
export function caretStopAt(
  stops: ReadonlyArray<VisualCaretStop>,
  offset: number,
  assoc: -1 | 0 | 1 = 0,
  preferredLevel?: number | null,
  preferredDir?: TextDirection | null,
): VisualCaretStop | null {
  if (!stops.length) return null;
  return stops[findVisualCaretStopIndex(stops, offset, assoc, preferredLevel, preferredDir)] ?? null;
}
