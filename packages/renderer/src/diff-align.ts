export type Match = [oldIndex: number, newIndex: number];

/** Beyond this many differences the best match so far is kept, and the search starts again from its end. */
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
  const out: Match[] = Array.from({ length: start }, (_, i) => [i, i]);
  for (let [i, j] = [start, start]; i < endA && j < endB; ) {
    const { matches, x, y } = search(a, b, i, j, endA, endB);
    for (const match of matches) out.push(match);
    i += x;
    j += y;
  }
  for (let i = 0; endA + i < a.length; i++) out.push([endA + i, endB + i]);
  return out;
}

/** Matches from one place on, and how far they reach: to the end, unless there are too many differences. */
function search(a: string[], b: string[], fromA: number, fromB: number, endA: number, endB: number): { matches: Match[]; x: number; y: number } {
  const n = endA - fromA;
  const m = endB - fromB;
  const max = Math.min(n + m, MAX_EDITS);
  const size = 2 * max + 2;
  const at = (k: number) => (k + size) % size;
  const best = new Int32Array(size);
  const trace: Int32Array[] = [];
  let reached = { x: 0, y: 0 };
  search: for (let d = 0; d <= max; d++) {
    trace.push(best.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && best[at(k - 1)]! < best[at(k + 1)]!) ? best[at(k + 1)]! : best[at(k - 1)]! + 1;
      while (x < n && x - k < m && a[fromA + x] === b[fromB + x - k]) x++;
      best[at(k)] = x;
      const y = x - k;
      if (x >= n && y >= m) {
        reached = { x: n, y: m };
        break search;
      }
      if (d === max && x <= n && y <= m && x + y > reached.x + reached.y) reached = { x, y };
    }
  }
  const matches: Match[] = [];
  let { x, y } = reached;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]!;
    const k = x - y;
    const down = k === -d || (k !== d && v[at(k - 1)]! < v[at(k + 1)]!);
    const prevX = d ? v[at(down ? k + 1 : k - 1)]! : 0;
    const prevY = d ? prevX - (down ? k + 1 : k - 1) : 0;
    while (x > prevX && y > prevY) matches.push([fromA + --x, fromB + --y]);
    x = prevX;
    y = prevY;
  }
  return { matches: matches.reverse(), ...reached };
}

/** Up to this many comparisons, every old item is compared with every new one. */
const MAX_SCORES = 10_000;
const WINDOW = 64;

/** Pair the most similar items of two lists without changing their order. Pairs that score 0 stay apart. */
export function pairSimilar(n: number, m: number, score: (i: number, j: number) => number): Match[] {
  if (n * m <= MAX_SCORES) return pairAll(n, m, score);
  // Long lists are compared in overlapping windows. Only pairs from the first half of a window are final.
  const out: Match[] = [];
  for (let [i, j] = [0, 0]; i < n && j < m; ) {
    const [restA, restB] = [n - i, m - j];
    const sizeA = Math.min(restA, Math.max(WINDOW, Math.floor(WINDOW ** 2 / restB)));
    const sizeB = Math.min(restB, Math.max(WINDOW, Math.floor(WINDOW ** 2 / restA)));
    const last = sizeA === restA && sizeB === restB;
    let [nextA, nextB] = [Math.ceil(sizeA / 2), Math.ceil(sizeB / 2)];
    const [halfA, halfB] = [nextA, nextB];
    for (const [x, y] of pairAll(sizeA, sizeB, (x, y) => score(i + x, j + y))) {
      if (!last && x >= halfA && y >= halfB) break;
      out.push([i + x, j + y]);
      nextA = Math.max(nextA, x + 1);
      nextB = Math.max(nextB, y + 1);
    }
    if (last) break;
    i += nextA;
    j += nextB;
  }
  return out;
}

function pairAll(n: number, m: number, score: (i: number, j: number) => number): Match[] {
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
