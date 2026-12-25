import type { FindQuery } from "./types.js";

/** Beyond this, highlighting costs more than it tells. Replace all is not limited. */
export const MAX_FIND_MATCHES = 10_000;

export interface FindMatch {
  from: number;
  to: number;
  /** What the match becomes when it is replaced. */
  insert: string;
}

export type FindMatcher = (text: string, limit?: number) => FindMatch[];

/** Arabic keyboards type other code points for letters that look the same in Persian text. */
const LOOKALIKES = ["\u06cc\u064a\u0649", "\u06a9\u0643"];

/** ZWNJ joins the parts of one Persian word. */
const WORD_CHAR = /[\p{L}\p{N}\p{M}_\u200c\u200d]/u;

function isWordAt(text: string, index: number): boolean {
  return index >= 0 && index < text.length && WORD_CHAR.test(text[index]!);
}

/** A side is a word boundary unless word characters touch on both sides of it. */
function isWholeWord(text: string, from: number, to: number): boolean {
  return !(isWordAt(text, from - 1) && isWordAt(text, from)) && !(isWordAt(text, to - 1) && isWordAt(text, to));
}

function literalPattern(query: FindQuery): string {
  return query.text.replace(/[\\^$.*+?()[\]{}|/]|[\u0643\u0649\u064a\u06a9\u06cc]/g, (c) => {
    const alike = query.matchCase ? undefined : LOOKALIKES.find((set) => set.includes(c));
    if (alike) return `[${alike}]`;
    return c.charCodeAt(0) < 128 ? `\\${c}` : c;
  });
}

function compile(query: FindQuery): RegExp | null {
  const pattern = query.regexp ? query.text : literalPattern(query);
  const flags = query.matchCase ? "gm" : "gim";
  for (const f of [`${flags}u`, flags]) {
    try {
      return new RegExp(pattern, f);
    } catch {
      /* `\-` and similar are only accepted without the `u` flag. */
    }
  }
  return null;
}

/** `$1`, `$&`, `$$`, `\n` and `\t`, as in other editors. */
function expand(template: string, m: RegExpExecArray): string {
  return template.replace(/\\([nt\\])|\$(\$|&|\d{1,2})/g, (all, escape?: string, ref?: string) => {
    if (escape) return escape === "n" ? "\n" : escape === "t" ? "\t" : "\\";
    if (ref === "$") return "$";
    if (ref === "&") return m[0];
    const n = Number(ref);
    if (n > 0 && n < m.length) return m[n] ?? "";
    const first = Number(ref![0]);
    return ref!.length === 2 && first > 0 && first < m.length ? (m[first] ?? "") + ref![1] : all;
  });
}

/** Null when the query is not a valid regular expression. */
export function createFindMatcher(query: FindQuery): FindMatcher | null {
  if (!query.text) return () => [];
  const re = compile(query);
  if (!re) return null;
  return (text, limit = Infinity) => {
    const out: FindMatch[] = [];
    re.lastIndex = 0;
    for (let m = re.exec(text); m && out.length < limit; m = re.exec(text)) {
      const from = m.index;
      const to = from + m[0].length;
      if (from === to) {
        // By code point: a `u` pattern steps back from the middle of a surrogate pair.
        re.lastIndex = to + ((text.codePointAt(to) ?? 0) > 0xffff ? 2 : 1);
        continue;
      }
      if (query.wholeWord && !isWholeWord(text, from, to)) continue;
      out.push({ from, to, insert: query.regexp ? expand(query.replace, m) : query.replace });
    }
    return out;
  };
}

/** 1-based index of the match that is exactly `from..to`, or 0. */
export function findMatchIndex(matches: readonly FindMatch[], from: number, to: number): number {
  const i = firstMatchFrom(matches, from);
  return matches[i]?.from === from && matches[i]?.to === to ? i + 1 : 0;
}

function firstMatchFrom(matches: readonly FindMatch[], pos: number): number {
  let lo = 0;
  let hi = matches.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (matches[mid]!.from < pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The match to go to from a selection, wrapping around the document:
 * 1 is the next one, -1 the previous one, and 0 the one at the selection or after it.
 */
export function stepFindMatch(
  matches: readonly FindMatch[],
  selection: { from: number; to: number },
  dir: -1 | 0 | 1,
): FindMatch | undefined {
  let i = firstMatchFrom(matches, selection.from);
  if (dir < 0) i--;
  else if (dir > 0 && findMatchIndex(matches, selection.from, selection.to)) i++;
  return matches[(i + matches.length) % matches.length];
}
