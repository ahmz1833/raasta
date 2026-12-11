import type { Nodes, Root, RootContent } from "mdast";
import type { LineIndex } from "./positions.js";

/**
 * micromark's parse time grows super-linearly with document size (one flat
 * event list that is spliced repeatedly), so large documents are parsed as
 * independent top-level chunks and stitched back together. A boundary is only
 * placed where block structure provably resets: a blank line followed by a
 * heading or a paragraph starting with a letter at column 0, outside fences,
 * math blocks, front matter, JSX elements and expressions. Documents with
 * reference/footnote definitions are never chunked (definitions are global),
 * and any chunk that fails to parse makes the caller parse the whole source.
 */
const CHUNK_MIN_SOURCE = 48 * 1024;
const CHUNK_TARGET = 12 * 1024;

const DEFINITION_RE = /^ {0,3}\[[^\]\n]+\]:/m;
const HTML_MULTILINE_RE = /<(?:pre|script|style|textarea)\b|<!--|<\?|<!\[CDATA\[/i;
const CONTAINER_PREFIX_RE = /^(?:[ \t]*(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))*[ \t]*/;
const FENCE_RE = /^(`{3,}|~{3,})/;
const BOUNDARY_START_RE = /^(?:#{1,6}(?:[ \t]|$)|\p{L})/u;
const INLINE_CODE_RE = /(`+)[^`]*?\1/g;

export function chunkStarts(source: string, mdx: boolean): number[] {
  if (source.length < CHUNK_MIN_SOURCE || DEFINITION_RE.test(source)) return [];
  if (!mdx && HTML_MULTILINE_RE.test(source)) return [];

  const starts: number[] = [];
  let pos = 0;
  let last = 0;
  let fence: string | null = null;
  let math = false;
  let jsxDepth = 0;
  let braceDepth = 0;
  let prevBlank = false;

  if (source.startsWith("---\n") || source.startsWith("---\r\n")) {
    const end = source.search(/\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
    if (end === -1) return [];
    pos = source.indexOf("\n", end + 1) + 1 || source.length;
  }

  while (pos < source.length) {
    let next = source.indexOf("\n", pos);
    if (next === -1) next = source.length;
    const line = source.slice(pos, next);
    const lineStart = pos;
    pos = next + 1;

    if (
      prevBlank &&
      fence === null &&
      !math &&
      jsxDepth === 0 &&
      braceDepth === 0 &&
      lineStart - last >= CHUNK_TARGET &&
      BOUNDARY_START_RE.test(line)
    ) {
      starts.push(lineStart);
      last = lineStart;
    }

    const content = line.slice(CONTAINER_PREFIX_RE.exec(line)![0].length);
    prevBlank = line.trim() === "";

    if (fence !== null) {
      const m = FENCE_RE.exec(content);
      if (m && m[1]![0] === fence[0] && m[1]!.length >= fence.length && content.slice(m[1]!.length).trim() === "") fence = null;
      continue;
    }
    const open = FENCE_RE.exec(content);
    if (open) {
      fence = open[1]!;
      continue;
    }
    const trimmed = content.trim();
    if (math) {
      if (trimmed.endsWith("$$")) math = false;
      continue;
    }
    if (trimmed.startsWith("$$")) {
      math = !(trimmed.length > 2 && trimmed.endsWith("$$"));
      continue;
    }
    if (!mdx) continue;

    const text = content.replace(/\\./g, "").replace(INLINE_CODE_RE, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "{") braceDepth++;
      else if (c === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (c === "<") {
        const n = text[i + 1];
        if (n === "/") jsxDepth = Math.max(0, jsxDepth - 1);
        else if (n !== undefined && /[A-Za-z]/.test(n)) jsxDepth++;
      } else if (c === "/" && text[i + 1] === ">") jsxDepth = Math.max(0, jsxDepth - 1);
    }
  }
  return starts;
}

/** Concatenate chunk trees, shifting their positions into whole-document coordinates. */
export function mergeChunks(parts: Array<{ tree: Root; offset: number }>, lines: LineIndex): Root {
  const children: RootContent[] = [];
  for (const { tree, offset } of parts) {
    const lineDelta = lines.lineCol(offset).line - 1;
    for (const child of tree.children) {
      if (offset > 0) shiftNode(child, offset, lineDelta);
      children.push(child);
    }
  }
  const end = lines.source.length;
  return {
    type: "root",
    children,
    position: { start: { line: 1, column: 1, offset: 0 }, end: { ...lines.lineCol(end), offset: end } },
  };
}

type Point = { line: number; column: number; offset?: number };

function shiftPoint(p: Point | undefined, offset: number, lineDelta: number): void {
  if (!p) return;
  p.line += lineDelta;
  if (typeof p.offset === "number") p.offset += offset;
}

function shiftNode(node: Nodes, offset: number, lineDelta: number): void {
  if (node.position) {
    shiftPoint(node.position.start, offset, lineDelta);
    shiftPoint(node.position.end, offset, lineDelta);
  }
  const n = node as unknown as {
    attributes?: Array<{ position?: { start: Point; end: Point }; value?: unknown; data?: { estree?: unknown } }>;
    data?: { estree?: unknown };
  };
  if (n.data?.estree) shiftEstree(n.data.estree, offset, lineDelta);
  if (n.attributes) {
    for (const a of n.attributes) {
      if (a.position) {
        shiftPoint(a.position.start, offset, lineDelta);
        shiftPoint(a.position.end, offset, lineDelta);
      }
      if (a.data?.estree) shiftEstree(a.data.estree, offset, lineDelta);
      const v = a.value as { data?: { estree?: unknown } } | null | undefined;
      if (v && typeof v === "object" && v.data?.estree) shiftEstree(v.data.estree, offset, lineDelta);
    }
  }
  if ("children" in node) for (const c of node.children as Nodes[]) shiftNode(c, offset, lineDelta);
}

function shiftEstree(value: unknown, offset: number, lineDelta: number, seen = new Set<object>()): void {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const v of value) shiftEstree(v, offset, lineDelta, seen);
    return;
  }
  const o = value as Record<string, unknown>;
  if (typeof o.type === "string") {
    if (typeof o.start === "number") o.start += offset;
    if (typeof o.end === "number") o.end += offset;
    if (Array.isArray(o.range)) o.range = (o.range as number[]).map((x) => x + offset);
    const loc = o.loc as { start?: Point; end?: Point } | undefined;
    if (loc) {
      shiftPoint(loc.start, offset, lineDelta);
      shiftPoint(loc.end, offset, lineDelta);
    }
  }
  for (const [k, v] of Object.entries(o)) {
    if (k !== "loc" && k !== "range" && v && typeof v === "object") shiftEstree(v, offset, lineDelta, seen);
  }
}
