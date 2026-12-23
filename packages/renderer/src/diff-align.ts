export type Match = [oldIndex: number, newIndex: number];

/** Beyond this many differences the inputs share too little for an exact answer to be worth its cost. */
const MAX_EDITS = 2000;

/** Longest common subsequence of two key lists (Myers' O(ND) algorithm), as pairs of indexes. */
export function align(a: string[], b: string[]): Match[] {
  let start = 0;
  let endA = a.length;
  let endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head: Match[] = Array.from({ length: start }, (_, i) => [i, i]);
  const tail: Match[] = Array.from({ length: a.length - endA }, (_, i) => [endA + i, endB + i]);
  const n = endA - start;
  const m = endB - start;
  if (!n || !m) return [...head, ...tail];

  const max = Math.min(n + m, MAX_EDITS);
  const size = 2 * max + 2;
  const at = (k: number) => (k + size) % size;
  const best = new Int32Array(size);
  const trace: Int32Array[] = [];
  let edits = -1;
  search: for (let d = 0; d <= max; d++) {
    trace.push(best.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && best[at(k - 1)]! < best[at(k + 1)]!) ? best[at(k + 1)]! : best[at(k - 1)]! + 1;
      while (x < n && x - k < m && a[start + x] === b[start + x - k]) x++;
      best[at(k)] = x;
      if (x >= n && x - k >= m) {
        edits = d;
        break search;
      }
    }
  }
  const middle: Match[] = [];
  let x = n;
  let y = m;
  for (let d = edits; d >= 0; d--) {
    const v = trace[d]!;
    const k = x - y;
    const down = k === -d || (k !== d && v[at(k - 1)]! < v[at(k + 1)]!);
    const prevX = d ? v[at(down ? k + 1 : k - 1)]! : 0;
    const prevY = d ? prevX - (down ? k + 1 : k - 1) : 0;
    while (x > prevX && y > prevY) middle.push([start + --x, start + --y]);
    x = prevX;
    y = prevY;
  }
  return [...head, ...middle.reverse(), ...tail];
}

/** Pair the most similar items of two lists without changing their order. Pairs that score 0 stay apart. */
export function pairSimilar(n: number, m: number, score: (i: number, j: number) => number): Match[] {
  if (!n || !m) return [];
  if (n * m > 10_000) return [];
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const scores = Array.from({ length: n }, (_, i) => Float64Array.from({ length: m }, (_, j) => score(i, j)));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      const s = scores[i]![j]!;
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, s > 0 ? s + best[i + 1]![j + 1]! : 0);
    }
  const out: Match[] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    const s = scores[i]![j]!;
    if (s > 0 && best[i]![j] === s + best[i + 1]![j + 1]!) out.push([i++, j++]);
    else if (best[i]![j] === best[i + 1]![j]) i++;
    else j++;
  }
  return out;
}

const segmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("fa", { granularity: "word" })
    : null;

/** Words, and the characters between them. A half-space (ZWNJ) belongs to its word. */
export function words(text: string): string[] {
  if (!segmenter) return text.match(/[\p{L}\p{M}\p{N}_\u200c\u200d]+|\s+|./gsu) ?? [];
  const out: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    // Not every engine keeps a half-space inside the word.
    if (out.length && (/^[\u200c\u200d]/.test(segment) || /[\u200c\u200d]$/.test(out.at(-1)!))) out[out.length - 1] += segment;
    else out.push(segment);
  }
  return out;
}
