import type { BlockDirection, TextDirection } from "./types.js";

const LRM = 0x200e;
const RLM = 0x200f;
const ALM = 0x061c;
const LRM_CHAR = "\u200E";
const RLM_CHAR = "\u200F";
const DIR_MARKS_RE = /^[\u200E\u200F\u061C]+/;
const LETTER = /\p{L}|\p{Nl}/u;

export interface LeadingDirMarkSpan {
  dir: TextDirection;
  from: number;
  to: number;
}

export interface LineDirectionMarkResult {
  text: string;
  markStart: number;
  oldMarkEnd: number;
  newMarkEnd: number;
}

export interface DirectionCounts {
  rtl: number;
  ltr: number;
  first: TextDirection | null;
}

function isDirMarkCodePoint(cp: number): boolean {
  return cp === LRM || cp === RLM || cp === ALM;
}

function isRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x08ff) ||
    (cp >= 0xfb1d && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfefe) ||
    (cp >= 0x10800 && cp <= 0x10fff) ||
    (cp >= 0x1e800 && cp <= 0x1efff)
  );
}

/** Arabic-script code points that are weak/neutral (digits, separators, marks). */
function isRtlWeak(cp: number): boolean {
  return (
    (cp >= 0x0660 && cp <= 0x066c) || // Arabic-Indic digits + separators (AN)
    (cp >= 0x06f0 && cp <= 0x06f9) || // Extended Arabic-Indic digits (EN)
    cp === 0x060c || // Arabic comma (CS)
    (cp >= 0x064b && cp <= 0x065f) || // harakat (NSM)
    cp === 0x0670 ||
    (cp >= 0x06d6 && cp <= 0x06ed && cp !== 0x06e5 && cp !== 0x06e6) ||
    cp === 0x0640 // tatweel: joins but carries no direction for our purposes
  );
}

/** Bidi strong class of a single code point: rtl, ltr, or null (weak/neutral). */
export function strongDirection(cp: number): TextDirection | null {
  if (cp === LRM) return "ltr";
  if (cp === RLM || cp === ALM) return "rtl";
  if (cp < 0x41) return null;
  if (isRtlCodePoint(cp)) return isRtlWeak(cp) ? null : "rtl";
  return LETTER.test(String.fromCodePoint(cp)) ? "ltr" : null;
}

/**
 * Inspect leading explicit direction marks (`LRM` / `RLM` / `ALM`) starting at `from`.
 * Spans the whole contiguous run so duplicate or conflicting marks are replaced cleanly.
 */
export function leadingDirMarkSpan(text: string, from = 0, to = text.length): LeadingDirMarkSpan | null {
  let i = from;
  let dir: TextDirection | null = null;
  while (i < to) {
    const cp = text.codePointAt(i)!;
    if (!isDirMarkCodePoint(cp)) break;
    if (dir === null) dir = cp === LRM ? "ltr" : "rtl";
    i++;
  }
  return dir ? { dir, from, to: i } : null;
}

/** Leading explicit direction mark at `from`, if any. */
export function leadingDirMark(text: string, from = 0, to = text.length): TextDirection | null {
  return leadingDirMarkSpan(text, from, to)?.dir ?? null;
}

/** Strip leading `LRM` / `RLM` / `ALM` marks from the start of a string. */
export function stripLeadingDirMarks(text: string): string {
  return text.replace(DIR_MARKS_RE, "");
}

/** Apply an explicit leading `LRM` / `RLM`, or strip marks cleanly when `auto`. */
export function applyLeadingDirMark(text: string, dir: BlockDirection): string {
  const cleaned = stripLeadingDirMarks(text);
  if (dir === "rtl") return RLM_CHAR + cleaned;
  if (dir === "ltr") return LRM_CHAR + cleaned;
  return cleaned;
}

/** Apply `RLM` / `LRM` (or remove all leading direction marks in `auto`) after Markdown block prefixes. */
export function applyLineDirectionMark(line: string, dir: BlockDirection): LineDirectionMarkResult {
  const markStart = blockPrefixLength(line);
  const span = leadingDirMarkSpan(line, markStart);
  const oldMarkEnd = span ? span.to : markStart;
  const mark = dir === "rtl" ? RLM_CHAR : dir === "ltr" ? LRM_CHAR : "";
  return {
    text: line.slice(0, markStart) + mark + line.slice(oldMarkEnd),
    markStart,
    oldMarkEnd,
    newMarkEnd: markStart + mark.length,
  };
}

/**
 * Tri-state direction cycle:
 * first toggle flips away from the line's natural direction so the effect is immediately visible;
 * second forces the natural direction explicitly;
 * third returns to `auto` with no hidden marks.
 */
export function nextDirectionOverride(current: BlockDirection, natural: TextDirection): BlockDirection {
  const opposite: TextDirection = natural === "rtl" ? "ltr" : "rtl";
  if (current === "auto") return opposite;
  if (current === opposite) return natural;
  return "auto";
}

/**
 * Accumulate strong prose character counts across `text[from..to)`.
 * Explicit `LRM`/`RLM`/`ALM` control marks are skipped here so they do not skew the language ratio.
 */
export function countStrongDirections(
  text: string,
  from = 0,
  to = text.length,
  acc: DirectionCounts = { rtl: 0, ltr: 0, first: null },
): DirectionCounts {
  const limit = Math.min(to, text.length);
  for (let i = Math.max(0, from); i < limit; i++) {
    const cp = text.codePointAt(i)!;
    if (cp > 0xffff) i++;
    if (isDirMarkCodePoint(cp)) continue;
    const d = strongDirection(cp);
    // Arabic punctuation can have a strong bidi class without being a letter of the prose.
    if (d === "rtl" && LETTER.test(String.fromCodePoint(cp))) {
      acc.rtl++;
      if (!acc.first) acc.first = "rtl";
    } else if (d === "ltr") {
      acc.ltr++;
      if (!acc.first) acc.first = "ltr";
    }
  }
  return acc;
}

/** Technical prose often contains English names. Exactly 30% stays LTR. */
export function detectMajorityDirection(counts: DirectionCounts): TextDirection | null {
  const total = counts.rtl + counts.ltr;
  if (!total) return null;
  return counts.rtl * 10 > total * 3 ? "rtl" : "ltr";
}

export function detectDirection(text: string, from = 0, to = text.length): TextDirection | null {
  const explicit = leadingDirMark(text, from, to);
  if (explicit) return explicit;
  return detectMajorityDirection(countStrongDirections(text, from, to));
}

/** True if text contains any strong RTL character. */
export function hasRtl(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const cp = text.codePointAt(i)!;
    if (cp > 0xffff) i++;
    if (strongDirection(cp) === "rtl") return true;
  }
  return false;
}

export interface TextRange {
  from: number;
  to: number;
}

// Order matters: earlier alternatives win when ranges start at the same offset.
const LTR_ISLAND_RE = new RegExp(
  [
    "(?<!\\\\)(`+)[^`]*?\\1", // inline code
    "(?<!\\\\)(?:\\$\\$[^$]+\\$\\$|\\$(?!\\s)[^$\\n]+?(?<![\\s\\\\])\\$)", // inline math
    "\\]\\([^)\\s]*(?:\\s+\"[^\"]*\")?\\)", // link destination
    "<(?:https?:|mailto:)[^>\\s]+>", // autolink
    "\\b(?:https?:\\/\\/|www\\.)[^\\s<>()\\[\\]\"'«»،؛]+[^\\s<>()\\[\\]\"'«»،؛.,:;!?؟]", // bare URL
    "(?<!\\\\)<\\/?[A-Za-z][\\w.:-]*(?:\\s+[^<>]*?)?\\/?>|(?<!\\\\)<\\/?>", // HTML / JSX tag, fragment
    "(?<!\\\\)\\{[^{}\\n]*\\}", // MDX expression
  ].join("|"),
  "g",
);

/**
 * Ranges inside a single line of Markdown source that must be rendered as
 * isolated LTR runs (code, math, URLs, tags). Isolating them stops neutral
 * punctuation from being reordered across them in RTL lines.
 */
export function findLtrIslands(line: string): TextRange[] {
  const out: TextRange[] = [];
  LTR_ISLAND_RE.lastIndex = 0;
  for (let m = LTR_ISLAND_RE.exec(line); m; m = LTR_ISLAND_RE.exec(line)) {
    if (m[0].length === 0) {
      LTR_ISLAND_RE.lastIndex++;
      continue;
    }
    // A link destination island starts after `](`'s `]` so the link text keeps its own direction.
    const start = m[0].startsWith("](") ? m.index + 1 : m.index;
    out.push({ from: start, to: m.index + m[0].length });
  }
  return out;
}

export interface AttachedSymbols extends TextRange {
  dir: TextDirection;
}

const RTL_LETTER = "(?=[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefe])\\p{L}";
const LTR_LETTER = "(?![\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefe])\\p{L}";
// Sentence punctuation, quotes and brackets are left out: they belong to the paragraph.
const SYMBOLS = "<>*/\\\\~@#$%&+=_^|\\-";
const SYMBOL_RE = new RegExp(`[${SYMBOLS}]`);
/** Letters and symbols with nothing between them, so symbols can only be attached at its two ends. */
const CHUNK_RE = new RegExp(`(?:<!|[\\p{L}\\p{M}\\p{N}\\u200c\\ufffc${SYMBOLS}.])+`, "gu");
const PREFIX_RE = new RegExp(`^(?:<!|[${SYMBOLS}.])+`);
const WORD_TAIL_RE = /[\p{M}\p{N}\u200c_.-]/u;

const attachedRes = (letter: string, other: string) => ({
  tag: new RegExp(`<\\/?${letter}(?:(?!${other})[^<>\\n])*>`, "gu"),
  letter: new RegExp(letter, "u"),
  start: new RegExp(`\\p{N}*${letter}`, "uy"),
});
const ATTACHED_RE = { ltr: attachedRes(LTR_LETTER, RTL_LETTER), rtl: attachedRes(RTL_LETTER, LTR_LETTER) };

/**
 * Symbols written against a word of the direction opposite to `base`, with no space between.
 * Plain UAX #9 gives them the paragraph's direction, which moves them to the wrong side of
 * the word. Symbols that touch both directions stay with the paragraph.
 */
export function findAttachedSymbols(text: string, base: TextDirection): AttachedSymbols[] {
  const dir: TextDirection = base === "rtl" ? "ltr" : "rtl";
  const { tag, letter, start } = ATTACHED_RE[dir];
  const out: AttachedSymbols[] = [];
  const rest = text.replace(tag, (match, at: number) => {
    out.push({ from: at, to: at + match.length, dir });
    return "\ufffc".repeat(match.length);
  });
  for (const { 0: chunk, index } of rest.matchAll(CHUNK_RE)) {
    const prefix = PREFIX_RE.exec(chunk)?.[0].length ?? 0;
    start.lastIndex = prefix;
    if (prefix && start.test(chunk)) out.push({ from: index, to: index + prefix, dir });

    let to = chunk.length;
    while (to > prefix && chunk[to - 1] === ".") to--;
    let from = to;
    while (from > prefix && (chunk[from - 1] === "." || SYMBOL_RE.test(chunk[from - 1]!))) from--;
    let word = from;
    while (word > prefix && WORD_TAIL_RE.test(chunk[word - 1]!)) word--;
    if (from < to && word > prefix && letter.test(chunk[word - 1]!)) out.push({ from: index + from, to: index + to, dir });
  }
  return out.sort((a, b) => a.from - b.from);
}

const CONTAINER_RE = /[ \t]*(?:>|[-*+](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))[ \t]*/y;
const TASK_RE = /\[[ xX]\](?:[ \t]+|$)/y;
const CALLOUT_RE = /\[![A-Za-z][\w-]*\][+-]?(?:[ \t]+|$)/y;
const FOOTNOTE_DEF_RE = /\[\^[^\]\s]+\]:[ \t]*/y;
const HEADING_RE = /[ \t]{0,3}#{1,6}(?:[ \t]+|$)/y;

function stickyMatch(re: RegExp, line: string, pos: number): number {
  re.lastIndex = pos;
  return re.test(line) ? re.lastIndex : pos;
}

/**
 * Length of the Markdown block syntax at the start of a source line:
 * blockquote markers, list markers (any nesting), task boxes, callout
 * markers (`> [!note]+ `), footnote labels and ATX heading markers.
 */
export function blockPrefixLength(line: string): number {
  let pos = 0;
  let quoted = false;
  for (;;) {
    CONTAINER_RE.lastIndex = pos;
    const m = CONTAINER_RE.exec(line);
    if (!m || CONTAINER_RE.lastIndex === pos) break;
    if (m[0].includes(">")) quoted = true;
    pos = CONTAINER_RE.lastIndex;
  }
  pos = stickyMatch(TASK_RE, line, pos);
  if (quoted) pos = stickyMatch(CALLOUT_RE, line, pos);
  if (pos === 0) pos = stickyMatch(FOOTNOTE_DEF_RE, line, pos);
  return stickyMatch(HEADING_RE, line, pos);
}

/** The line without its Markdown block prefix (see `blockPrefixLength`). */
export function stripBlockPrefix(line: string): string {
  return line.slice(blockPrefixLength(line));
}

const IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/g;

/**
 * Direction of a single Markdown source line:
 * 1. Explicit leading `RLM`/`LRM`/`ALM` right after block prefixes (`#`, `>`, `-`, `1.`, `- [ ]`, `> [!note]`).
 * 2. More than 30% RTL prose letters (skipping images, code, math, URLs, tags, and expressions).
 * 3. Islands-only lines resolve to `ltr`; neutral lines return `null`.
 */
export function detectLineDirection(line: string): TextDirection | null {
  const prefix = blockPrefixLength(line);
  const explicit = leadingDirMark(line, prefix);
  if (explicit) return explicit;

  const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
  const hasIsland = countLineProse(line, prefix, counts);
  return detectMajorityDirection(counts) ?? (hasIsland ? "ltr" : null);
}

function countLineProse(line: string, prefix: number, counts: DirectionCounts): boolean {
  const islands = findLtrIslands(line);
  IMAGE_RE.lastIndex = 0;
  for (let m = IMAGE_RE.exec(line); m; m = IMAGE_RE.exec(line)) {
    islands.push({ from: m.index, to: m.index + m[0].length });
  }
  islands.sort((a, b) => a.from - b.from || b.to - a.to);

  let pos = prefix;
  for (const island of islands) {
    if (island.to <= pos) continue;
    if (island.from > pos) countStrongDirections(line, pos, island.from, counts);
    pos = Math.max(pos, island.to);
  }
  if (pos < line.length) countStrongDirections(line, pos, line.length, counts);

  return islands.some((r) => r.to > prefix);
}

const FENCE_RE = /^[ \t]*(?:(?:>|[-*+]|\d{1,9}[.)])[ \t]*)*(`{3,}|~{3,})/;

function visitSourceLines(lines: string[], visit: (index: number, prose: string | null) => void): void {
  let fence: string | null = null;
  let math = false;
  let front = lines[0]?.trimEnd() === "---";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, "");
    if (front) {
      visit(i, null);
      if (i > 0 && (line.trimEnd() === "---" || line.trimEnd() === "...")) front = false;
      continue;
    }
    if (fence) {
      visit(i, null);
      const close = FENCE_RE.exec(line);
      if (close && close[1]![0] === fence[0] && close[1]!.length >= fence.length && line.slice(close.index + close[0].length).trim() === "") fence = null;
      continue;
    }
    if (math) {
      visit(i, null);
      if (stripBlockPrefix(line).trim().endsWith("$$")) math = false;
      continue;
    }
    const open = FENCE_RE.exec(line);
    if (open) {
      fence = open[1]!;
      visit(i, null);
      continue;
    }
    const content = stripBlockPrefix(line).trim();
    if (content.startsWith("$$")) {
      math = !(content.length > 2 && content.endsWith("$$"));
      visit(i, null);
      continue;
    }
    visit(i, content ? line : "");
  }
}

/** Document direction is weighted by prose letters so wrapping and short lines cannot skew the gutter. */
export function detectDocumentDirection(source: string, fallback: TextDirection): TextDirection {
  const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
  visitSourceLines(source.split(/\r\n?|\n/), (_, line) => {
    if (line) countLineProse(line, blockPrefixLength(line), counts);
  });
  return detectMajorityDirection(counts) ?? fallback;
}

export function detectSourceLineDirections(source: string, fallback: TextDirection): TextDirection[] {
  const lines = source.split("\n");
  const out: TextDirection[] = new Array(lines.length);
  let inherited: TextDirection | null = null;
  visitSourceLines(lines, (i, line) => {
    if (line === null) out[i] = "ltr";
    else if (!line) {
      inherited = null;
      out[i] = fallback;
    } else {
      inherited = detectLineDirection(line) ?? inherited ?? fallback;
      out[i] = inherited;
    }
  });
  return out;
}

/** Resolve an explicit/auto direction against content and a fallback. */
export function resolveDirection(
  explicit: "auto" | TextDirection | null | undefined,
  text: string,
  fallback: TextDirection,
): TextDirection {
  if (explicit === "rtl" || explicit === "ltr") return explicit;
  return detectDirection(text) ?? fallback;
}
