import type { Root } from "mdast";
import type { Fragment, Node as PMNode, Slice } from "prosemirror-model";
import type { MdxPipeline, SerializeOptions } from "@raasta/core";
import { schema } from "../schema.js";
import { N } from "../schema-types.js";
import { blockToMdast } from "./to-mdast.js";
import { isBridgeSourceMap, type BridgeOptions, type BridgeSourceMap, type MNode, type SourceMap, type SourceRange } from "./types.js";

interface ListStyle {
  bullet?: string;
  delimiter?: string;
}

interface CacheEntry {
  key: string;
  text: string;
}

/** Per-pipeline cache of re-serialized blocks: a changed block is serialized once per identity. */
const blockCache = new WeakMap<MdxPipeline, WeakMap<PMNode, CacheEntry>>();

function cacheFor(pipeline: MdxPipeline) {
  let c = blockCache.get(pipeline);
  if (!c) blockCache.set(pipeline, (c = new WeakMap()));
  return c;
}

function parseAst(pipeline: MdxPipeline, source: string): Root | null {
  const p = pipeline as MdxPipeline & { parseTree?: (s: string) => Root | null };
  try {
    return typeof p.parseTree === "function" ? p.parseTree(source) : pipeline.parse(source).tree;
  } catch {
    return null;
  }
}

function sameAst(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameAst(a[i], b[i])) return false;
    return true;
  }
  const oa = a as Record<string, unknown>;
  const ob = b as Record<string, unknown>;
  const keysA = Object.keys(oa).filter((k) => k !== "position");
  const keysB = Object.keys(ob).filter((k) => k !== "position");
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) if (!(k in ob) || !sameAst(oa[k], ob[k])) return false;
  return true;
}

/** Drop `\[` escapes added by mdast-util-to-markdown when unescaping parses to the same AST. */
function unescapeBrackets(text: string, pipeline: MdxPipeline): string {
  if (!text.includes("\\[")) return text;
  const positions: number[] = [];
  for (let i = 0; i < text.length - 1; i++) {
    if (text.charCodeAt(i) !== 92 || text.charCodeAt(i + 1) !== 91) continue;
    // Keep `\[^` escaped so literal text cannot bind to a footnote definition elsewhere.
    if (text.charCodeAt(i + 2) === 94) continue;
    let slashes = 0;
    for (let j = i - 1; j >= 0 && text.charCodeAt(j) === 92; j--) slashes++;
    if ((slashes & 1) === 0) positions.push(i);
  }
  if (positions.length === 0) return text;
  const base = parseAst(pipeline, text);
  if (!base) return text;

  let all = "";
  let last = 0;
  for (const pos of positions) {
    all += text.slice(last, pos);
    last = pos + 1;
  }
  all += text.slice(last);
  const allTree = parseAst(pipeline, all);
  if (allTree && sameAst(base, allTree)) return all;
  if (positions.length === 1) return text;

  let cur = text;
  for (let k = positions.length - 1; k >= 0; k--) {
    const pos = positions[k]!;
    const cand = cur.slice(0, pos) + cur.slice(pos + 1);
    const candTree = parseAst(pipeline, cand);
    if (candTree && sameAst(base, candTree)) cur = cand;
  }
  return cur;
}

function serializeNodes(nodes: MNode[], opts: BridgeOptions, style: ListStyle = {}): string {
  if (nodes.length === 0) return "";
  const so: SerializeOptions = {};
  if (style.bullet === "-" || style.bullet === "*" || style.bullet === "+") so.bullet = style.bullet;
  let out = opts.pipeline.serialize({ type: "root", children: nodes } as unknown as Root, so).replace(/\n$/, "");
  // The pipeline has no ordered-delimiter option; top-level item markers are the only column-0 numerals.
  if (style.delimiter === ")") out = out.replace(/^(\d+)\.(?= |$)/gm, "$1)");
  return unescapeBrackets(out, opts.pipeline);
}

/** Markdown for one top-level block (no trailing newline). Empty paragraphs serialize to "". */
export function serializeBlock(node: PMNode, opts: BridgeOptions, style: ListStyle = {}): string {
  const key = `${style.bullet ?? ""}|${style.delimiter ?? ""}`;
  const cache = cacheFor(opts.pipeline);
  const hit = cache.get(node);
  if (hit && hit.key === key) return hit.text;
  const text = serializeNodes(blockToMdast(node, { ...opts, verbatimRaw: true }), opts, style);
  cache.set(node, { key, text });
  return text;
}

/** Cached serialization if available (used for cheap line estimates). */
export function cachedBlockText(node: PMNode, pipeline: MdxPipeline): string | undefined {
  return cacheFor(pipeline).get(node)?.text;
}

function listStyle(node: PMNode, prev: PMNode | undefined, prevStyle: ListStyle | undefined): ListStyle {
  const style: ListStyle = {};
  if (node.type.name === "bullet_list") {
    style.bullet = node.attrs.bullet ?? "-";
    // Two adjacent lists with the same marker would merge into one when re-parsed.
    if (prev?.type === node.type && (prevStyle?.bullet ?? prev.attrs.bullet) === style.bullet) {
      style.bullet = style.bullet === "-" ? "*" : "-";
    }
  } else if (node.type.name === "ordered_list") {
    style.delimiter = node.attrs.delimiter ?? ".";
    if (prev?.type === node.type && (prevStyle?.delimiter ?? prev.attrs.delimiter) === style.delimiter) {
      style.delimiter = style.delimiter === "." ? ")" : ".";
    }
  }
  return style;
}

interface Chunk {
  node: PMNode;
  text: string;
  range?: SourceRange;
  /** Original index this chunk stands in for (matched, or positionally aligned replacement). */
  slot?: number;
}

function lookup(map: SourceMap, node: PMNode): SourceRange | undefined {
  const r = map.ranges.get(node);
  return r && r.start >= 0 ? r : undefined;
}

/**
 * Block-preserving serialization. Top-level nodes still present in `sourceMap`
 * (identity, or structural equality with the original at the expected index)
 * are copied verbatim; changed blocks are re-serialized; the original
 * inter-block whitespace is kept between originally adjacent blocks.
 */
export function docToMarkdown(doc: PMNode, options: BridgeOptions, sourceMap?: SourceMap): string {
  const chunks: Chunk[] = [];
  const bridgeMap = isBridgeSourceMap(sourceMap) ? sourceMap : undefined;
  let lastIndex = -1;
  let prevNode: PMNode | undefined;
  let prevStyle: ListStyle | undefined;
  doc.forEach((node) => {
    let range = sourceMap ? lookup(sourceMap, node) : undefined;
    if (!range && bridgeMap) {
      const candidate = bridgeMap.originals[lastIndex + 1];
      const entry = bridgeMap.entries[lastIndex + 1];
      if (candidate && entry && entry.start >= 0 && entry.type === node.type.name && node.eq(candidate)) {
        range = { start: entry.start, end: entry.end, index: entry.index };
        bridgeMap.ranges.set(node, range);
      }
    }
    let text: string;
    let style: ListStyle | undefined;
    if (range) {
      text = sourceMap!.source.slice(range.start, range.end);
      lastIndex = range.index;
    } else {
      style = listStyle(node, prevNode, prevStyle);
      text = serializeBlock(node, options, style);
    }
    if (text === "" && !range) return;
    chunks.push({ node, text, range, slot: range?.index });
    prevNode = node;
    prevStyle = style;
  });

  if (!sourceMap) {
    const body = chunks.map((c) => c.text).join("\n\n");
    return body ? `${body}\n` : "";
  }

  const source = sourceMap.source;
  const entries = bridgeMap?.entries;
  if (entries) alignReplacements(chunks, entries.length);

  let out = "";
  const first = chunks[0];
  if (first?.range && first.range.index === 0) out += source.slice(0, first.range.start);
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]!;
    if (i > 0) out += gapBetween(chunks[i - 1]!, c, source, entries);
    out += c.text;
  }
  out += trailing(chunks[chunks.length - 1], source, entries);
  return out;
}

/** A run of k changed blocks replacing exactly k originals takes over their slots (and gaps). */
function alignReplacements(chunks: Chunk[], total: number) {
  let i = 0;
  while (i < chunks.length) {
    if (chunks[i]!.slot !== undefined) {
      i++;
      continue;
    }
    let j = i;
    while (j < chunks.length && chunks[j]!.slot === undefined) j++;
    const before = i > 0 ? chunks[i - 1]!.slot! : -1;
    const after = j < chunks.length ? chunks[j]!.slot! : total;
    if (after - before - 1 === j - i) for (let k = i; k < j; k++) chunks[k]!.slot = before + 1 + (k - i);
    i = j;
  }
}

function gapBetween(a: Chunk, b: Chunk, source: string, entries: BridgeSourceMap["entries"] | undefined): string {
  if (a.range && b.range && b.range.index === a.range.index + 1) return source.slice(a.range.end, b.range.start);
  if (entries && a.slot !== undefined && b.slot === a.slot + 1) {
    const ea = entries[a.slot]!;
    const eb = entries[b.slot]!;
    if (ea.start >= 0 && eb.start >= 0) {
      const gap = source.slice(ea.end, eb.start);
      const blank = /\n[ \t]*\n/.test(gap);
      // A single-newline gap is only safe when the replacement has the same block type.
      const sameTypes = (a.range || a.node.type.name === ea.type) && (b.range || b.node.type.name === eb.type);
      if (/^\s*$/.test(gap) && (blank || sameTypes)) return gap;
    }
  }
  return "\n\n";
}

function trailing(last: Chunk | undefined, source: string, entries: BridgeSourceMap["entries"] | undefined): string {
  const lastEntry = entries?.length ? entries[entries.length - 1] : undefined;
  if (!lastEntry || lastEntry.end < 0) {
    // Whitespace-only (or unknown) original: keep it when nothing was typed, else mirror its final newline.
    if (!last) return /^\s*$/.test(source) ? source : "";
    return /\n$/.test(source) ? "\n" : "";
  }
  if (!last) return "";
  if (last.range && last.range.index === lastEntry.index) return source.slice(last.range.end);
  const tail = source.slice(lastEntry.end);
  return /^\s*$/.test(tail) ? tail : "\n";
}

/** PM slice → Markdown (copy-as-markdown). Open inline content is wrapped in a paragraph. */
export function serializeFragment(fragment: Fragment, options: BridgeOptions): string {
  const nodes: MNode[] = [];
  let inline: PMNode[] = [];
  let items: PMNode[] = [];
  let rows: PMNode[] = [];
  const flushInline = () => {
    if (inline.length) nodes.push(...blockToMdast(N.paragraph.create(null, inline), { ...options, verbatimRaw: true }));
    inline = [];
  };
  const flushItems = () => {
    if (items.length) nodes.push(...blockToMdast(N.bullet_list.create({ tight: true }, items), { ...options, verbatimRaw: true }));
    items = [];
  };
  const flushRows = () => {
    if (rows.length) nodes.push(...blockToMdast(N.table.create(null, rows), { ...options, verbatimRaw: true }));
    rows = [];
  };
  const flushAll = () => {
    flushInline();
    flushItems();
    flushRows();
  };
  fragment.forEach((child) => {
    if (child.isInline) {
      flushItems();
      flushRows();
      inline.push(child);
      return;
    }
    if (child.type.name === "list_item") {
      flushInline();
      flushRows();
      items.push(child);
      return;
    }
    if (child.type.name === "table_row") {
      flushInline();
      flushItems();
      rows.push(child);
      return;
    }
    flushAll();
    nodes.push(...blockToMdast(child, { ...options, verbatimRaw: true }));
  });
  flushAll();
  return serializeNodes(nodes, options);
}

export function serializeSlice(slice: Slice, options: BridgeOptions): string {
  return serializeFragment(slice.content, options);
}
