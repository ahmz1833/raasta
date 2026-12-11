import type { Node as PMNode } from "prosemirror-model";
import type { MdxPipeline } from "@raasta/core";
import { cachedBlockText } from "./serialize.js";
import { isBridgeSourceMap, type SourceMap } from "./types.js";

function lineStarts(map: SourceMap): number[] {
  if (isBridgeSourceMap(map) && map.lineStarts) return map.lineStarts;
  const starts = [0];
  const s = map.source;
  for (let i = s.indexOf("\n"); i !== -1; i = s.indexOf("\n", i + 1)) starts.push(i + 1);
  if (isBridgeSourceMap(map)) map.lineStarts = starts;
  return starts;
}

/** 1-based line of a UTF-16 offset. */
export function lineOfOffset(map: SourceMap, offset: number): number {
  const starts = lineStarts(map);
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function countNewlines(s: string): number {
  let n = 0;
  for (let i = s.indexOf("\n"); i !== -1; i = s.indexOf("\n", i + 1)) n++;
  return n;
}

/** Rough Markdown line count of a block without serializing it. */
export function estimateLines(node: PMNode): number {
  if (node.type.spec.code) {
    const body = countNewlines(node.textContent) + 1;
    return node.type.name === "raw_block" ? body : body + 2;
  }
  if (node.isTextblock) {
    let n = 1;
    node.forEach((c) => {
      if (c.type.name === "hard_break") n++;
      else if (c.isText) n += countNewlines(c.text ?? "");
    });
    return n;
  }
  if (node.type.name === "table") return node.childCount + 1;
  if (node.isLeaf || node.childCount === 0) return 1;
  let n = 0;
  node.forEach((c) => (n += estimateLines(c)));
  return Math.max(1, n);
}

/** Lines between the start of `node` and the position `offset` inside it. */
function linesWithin(node: PMNode, offset: number): number {
  if (node.type.spec.code) {
    const fence = node.type.name === "raw_block" ? 0 : 1;
    return fence + countNewlines(node.textBetween(0, Math.max(0, Math.min(offset, node.content.size))));
  }
  if (offset <= 0) return 0;
  if (node.isTextblock) {
    let n = 0;
    node.forEach((c, pos) => {
      if (pos >= offset) return;
      if (c.type.name === "hard_break") n++;
      else if (c.isText) n += countNewlines((c.text ?? "").slice(0, offset - pos));
    });
    return n;
  }
  let n = 0;
  let done = false;
  node.forEach((c, pos) => {
    if (done) return;
    if (offset < pos + c.nodeSize) {
      n += linesWithin(c, offset - pos - 1);
      done = true;
    } else n += estimateLines(c);
  });
  return n;
}

const startCache = new WeakMap<PMNode, { map: SourceMap | undefined; lines: number[] }>();

/** 1-based start line of every top-level block in the current Markdown output (approximate for edited blocks). */
export function blockStartLines(doc: PMNode, map: SourceMap | undefined, pipeline: MdxPipeline): number[] {
  const hit = startCache.get(doc);
  if (hit && hit.map === map) return hit.lines;
  const lines: number[] = [];
  let line = 1;
  let prevRange: { end: number; index: number } | undefined;
  let prevLines = 0;
  let first = true;
  doc.forEach((node) => {
    const range = map?.ranges.get(node);
    const matched = range && range.start >= 0 ? range : undefined;
    let size: number;
    if (matched && map) size = lineOfOffset(map, matched.end) - lineOfOffset(map, matched.start) + 1;
    else {
      const cached = cachedBlockText(node, pipeline);
      size = cached !== undefined ? (cached ? countNewlines(cached) + 1 : 0) : node.content.size === 0 && node.isTextblock ? 0 : estimateLines(node);
    }
    if (first) {
      if (matched && map) line = lineOfOffset(map, matched.start);
      first = false;
    } else if (prevLines > 0 || size > 0) {
      let gap = 2;
      if (matched && prevRange && map && matched.index === prevRange.index + 1) {
        gap = lineOfOffset(map, matched.start) - lineOfOffset(map, prevRange.end);
      }
      line += Math.max(prevLines - 1, 0) + gap;
    }
    lines.push(line);
    if (size > 0 || matched) {
      prevLines = size;
      prevRange = matched;
    }
  });
  startCache.set(doc, { map, lines });
  return lines;
}

/** Approximate 1-based Markdown line of a document position. */
export function lineAtPos(doc: PMNode, pos: number, map: SourceMap | undefined, pipeline: MdxPipeline): number {
  if (doc.childCount === 0) return 1;
  const clamped = Math.max(0, Math.min(pos, doc.content.size));
  const index = Math.min(doc.childCount - 1, doc.resolve(clamped).index(0));
  const starts = blockStartLines(doc, map, pipeline);
  let offset = 0;
  for (let i = 0; i < index; i++) offset += doc.child(i).nodeSize;
  const node = doc.child(index);
  return starts[index]! + linesWithin(node, clamped - offset - 1);
}

/** Index of the last top-level block starting at or before `line`. */
export function blockIndexAtLine(doc: PMNode, line: number, map: SourceMap | undefined, pipeline: MdxPipeline): number {
  const starts = blockStartLines(doc, map, pipeline);
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= line) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}
