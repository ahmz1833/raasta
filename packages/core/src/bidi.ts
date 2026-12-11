import type { TextDirection } from "./types.js";

const LRM = 0x200e;
const RLM = 0x200f;
const ALM = 0x061c;
const LETTER = /\p{L}|\p{Nl}/u;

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

/** Direction of the first strong character (UAX #9 rules P2/P3). */
export function detectDirection(text: string, from = 0, to = text.length): TextDirection | null {
  for (let i = from; i < to; i++) {
    const cp = text.codePointAt(i)!;
    if (cp > 0xffff) i++;
    const d = strongDirection(cp);
    if (d) return d;
  }
  return null;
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
 * Direction of a single Markdown source line, decided by the first strong
 * character of its *content*: block markers (`#`, `>`, `-`, `1.`, `- [ ]`,
 * `> [!note]`), images and LTR islands (code, URLs, math, tags) are skipped.
 * A line made only of islands is `ltr`; a line with no strong text is null.
 */
export function detectLineDirection(line: string): TextDirection | null {
  const prefix = blockPrefixLength(line);
  const islands = findLtrIslands(line);
  IMAGE_RE.lastIndex = 0;
  for (let m = IMAGE_RE.exec(line); m; m = IMAGE_RE.exec(line)) {
    islands.push({ from: m.index, to: m.index + m[0].length });
  }
  islands.sort((a, b) => a.from - b.from);
  let pos = prefix;
  for (const island of islands) {
    if (island.to <= pos) continue;
    const d = detectDirection(line, pos, Math.max(pos, island.from));
    if (d) return d;
    pos = Math.max(pos, island.to);
  }
  const rest = detectDirection(line, pos);
  if (rest) return rest;
  return islands.some((r) => r.to > prefix) ? "ltr" : null;
}

const FENCE_RE = /^[ \t]*(?:(?:>|[-*+]|\d{1,9}[.)])[ \t]*)*(`{3,}|~{3,})/;

/**
 * Per-line directions for a whole Markdown source (0-based array).
 * Code fences, math blocks and front matter are `ltr`. Lines without strong
 * text inherit from the previous line of the same block, else `fallback`.
 */
export function detectSourceLineDirections(source: string, fallback: TextDirection): TextDirection[] {
  const lines = source.split("\n");
  const out: TextDirection[] = new Array(lines.length);
  let fence: string | null = null;
  let math = false;
  let front = lines[0]?.trimEnd() === "---";
  let inherited: TextDirection | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, "");
    if (front) {
      out[i] = "ltr";
      if (i > 0 && (line.trimEnd() === "---" || line.trimEnd() === "...")) front = false;
      continue;
    }
    if (fence) {
      out[i] = "ltr";
      const close = FENCE_RE.exec(line);
      if (close && close[1]![0] === fence[0] && close[1]!.length >= fence.length && line.slice(close.index + close[0].length).trim() === "") fence = null;
      continue;
    }
    if (math) {
      out[i] = "ltr";
      if (stripBlockPrefix(line).trim().endsWith("$$")) math = false;
      continue;
    }
    const open = FENCE_RE.exec(line);
    if (open) {
      fence = open[1]!;
      out[i] = "ltr";
      continue;
    }
    const content = stripBlockPrefix(line).trim();
    if (content.startsWith("$$")) {
      math = !(content.length > 2 && content.endsWith("$$"));
      out[i] = "ltr";
      continue;
    }
    if (content === "") {
      inherited = null;
      out[i] = fallback;
      continue;
    }
    const d: TextDirection = detectLineDirection(line) ?? inherited ?? fallback;
    out[i] = d;
    inherited = d;
  }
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
