import type { Root } from "mdast";
import { Fragment, type Mark, type Node as PMNode } from "prosemirror-model";
import { readJsxProps, type JsxPropsResult } from "@raasta/core";
import { schema } from "../schema.js";
import { M, N } from "../schema-types.js";
import type { BridgeOptions, BridgeSourceMap, MNode } from "./types.js";

type RawFormat = "html" | "jsx" | "esm" | "expression" | "markdown";

interface Ctx {
  source: string;
  opts: BridgeOptions;
  /** Snippet parsing (paste / insertMarkdown): front matter is not allowed mid-document. */
  fragment: boolean;
}

interface Place {
  /** Nesting depth below the root; container prefixes are stripped from raw slices only when > 0. */
  depth: number;
  inQuote: boolean;
  /** Column (0-based) where the content of the innermost container starts. */
  column: number;
}

const TOP: Place = { depth: 0, inQuote: false, column: 0 };

function offsets(node: MNode): [number, number] | null {
  const s = node.position?.start.offset;
  const e = node.position?.end.offset;
  return typeof s === "number" && typeof e === "number" ? [s, e] : null;
}

/**
 * Original bytes of a node. Inside containers (lists, quotes) continuation
 * lines carry the container's prefix, which is not part of the node.
 */
function sliceOf(node: MNode, ctx: Ctx, place: Place): string | null {
  const r = offsets(node);
  if (!r) return null;
  const text = ctx.source.slice(r[0], r[1]);
  if (place.depth === 0 || !text.includes("\n")) return text;
  return stripContainerPrefix(text, place);
}

function stripContainerPrefix(text: string, place: Place): string {
  const lines = text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    let j = 0;
    while (j < line.length && j < place.column) {
      const c = line[j];
      if (c === " " || c === "\t" || (place.inQuote && c === ">")) j++;
      else break;
    }
    lines[i] = line.slice(j);
  }
  return lines.join("\n");
}

function innerSliceOf(node: MNode, ctx: Ctx, place: Place): string {
  const kids = node.children ?? [];
  if (kids.length === 0) return "";
  const first = offsets(kids[0]!);
  const last = offsets(kids[kids.length - 1]!);
  if (!first || !last) return "";
  const text = ctx.source.slice(first[0], last[1]);
  return place.depth === 0 || !text.includes("\n") ? text : stripContainerPrefix(text, place);
}

function fallbackSource(node: MNode, ctx: Ctx, inline: boolean): string {
  try {
    const children = inline ? [{ type: "paragraph", children: [node] }] : [node];
    return ctx.opts.pipeline.serialize({ type: "root", children } as unknown as Root).replace(/\n$/, "");
  } catch {
    return typeof node.value === "string" ? node.value : "";
  }
}

function text(value: string, marks?: readonly Mark[]): PMNode[] {
  return value ? [schema.text(value, marks)] : [];
}

function rawBlock(format: RawFormat, value: string): PMNode {
  return N.raw_block.create({ format }, text(value));
}

function rawInline(format: RawFormat, value: string, marks: readonly Mark[]): PMNode {
  return N.raw_inline.create({ format, value }, null, marks);
}

function blockRaw(node: MNode, ctx: Ctx, place: Place, format: RawFormat): PMNode {
  return rawBlock(format, sliceOf(node, ctx, place) ?? fallbackSource(node, ctx, false));
}

function inlineRaw(node: MNode, ctx: Ctx, place: Place, format: RawFormat, marks: readonly Mark[]): PMNode {
  return rawInline(format, sliceOf(node, ctx, place) ?? fallbackSource(node, ctx, true), marks);
}

function isComponentName(name: unknown): name is string {
  return typeof name === "string" && /^[A-Z]/.test(name);
}

/** Registered component with literal props, or null when it must stay a raw island. */
function componentInfo(node: MNode, ctx: Ctx) {
  const name = node.name;
  if (!isComponentName(name)) return null;
  const spec = ctx.opts.registry.get(name);
  if (!spec) return null;
  let result;
  try {
    // Third argument (expressions kept silently) is newer than some core builds; call loosely.
    result = (readJsxProps as (...args: unknown[]) => JsxPropsResult)(node, spec, { allowExpressions: true });
  } catch {
    return null;
  }
  if (!result.literal) return null;
  if (!spec.hasChildren && (node.children?.length ?? 0) > 0) return null;
  return { spec, props: result.props };
}

function ensureBlocks(nodes: PMNode[]): PMNode[] {
  return nodes.length ? nodes : [N.paragraph.create()];
}

function listMarker(item: MNode | undefined, ctx: Ctx): { bullet: string; delimiter: string } {
  const r = item ? offsets(item) : null;
  const head = r ? ctx.source.slice(r[0], r[0] + 12) : "";
  const bullet = /^[-*+]/.exec(head)?.[0] ?? "-";
  const delimiter = /^\d+([.)])/.exec(head)?.[1] ?? ".";
  return { bullet, delimiter };
}

function childPlace(child: MNode, place: Place, quote: boolean): Place {
  return {
    depth: place.depth + 1,
    inQuote: place.inQuote || quote,
    column: (child.position?.start.column ?? 1) - 1,
  };
}

function blocks(parent: MNode, ctx: Ctx, place: Place, quote = false): PMNode[] {
  const out: PMNode[] = [];
  for (const child of parent.children ?? []) {
    out.push(convertBlock(child, ctx, childPlace(child, place, quote), false));
  }
  return out;
}

export function convertBlock(node: MNode, ctx: Ctx, place: Place, first: boolean): PMNode {
  const n = N;
  switch (node.type) {
    case "paragraph":
      return n.paragraph.create(null, inlines(node.children ?? [], [], ctx, place));
    case "heading":
      return n.heading.create(
        { level: Math.min(6, Math.max(1, Number(node.depth) || 1)) },
        inlines(node.children ?? [], [], ctx, place),
      );
    case "thematicBreak":
      return n.horizontal_rule.create();
    case "blockquote":
      return n.blockquote.create(null, ensureBlocks(blocks(node, ctx, place, true)));
    case "callout":
      return n.callout.create(
        {
          kind: typeof node.kind === "string" ? node.kind : "note",
          title: typeof node.title === "string" ? node.title : null,
          fold: node.fold === "+" || node.fold === "-" ? node.fold : null,
        },
        ensureBlocks(blocks(node, ctx, place, true)),
      );
    case "list": {
      const items = (node.children ?? []).map((item) => convertListItem(item, ctx, childPlace(item, place, false)));
      if (items.length === 0) items.push(n.list_item.create(null, n.paragraph.create()));
      const tight = !node.spread;
      const marker = listMarker(node.children?.[0], ctx);
      if (node.ordered) {
        const order = typeof node.start === "number" ? node.start : 1;
        return n.ordered_list.create({ order, tight, delimiter: marker.delimiter }, items);
      }
      return n.bullet_list.create({ tight, bullet: marker.bullet }, items);
    }
    case "listItem":
      return n.bullet_list.create(null, convertListItem(node, ctx, place));
    case "code":
      return n.code_block.create(
        { lang: typeof node.lang === "string" ? node.lang : "", meta: typeof node.meta === "string" ? node.meta : "" },
        text(node.value ?? ""),
      );
    case "math":
      return n.math_block.create({ meta: typeof node.meta === "string" ? node.meta : "" }, text(node.value ?? ""));
    case "yaml":
      if (first && !ctx.fragment) return n.frontmatter.create(null, text(node.value ?? ""));
      return blockRaw(node, ctx, place, "markdown");
    case "table":
      return convertTable(node, ctx, place);
    case "html":
      return rawBlock("html", place.depth === 0 ? (sliceOf(node, ctx, place) ?? node.value ?? "") : (node.value ?? ""));
    case "mdxjsEsm":
      return rawBlock("esm", place.depth === 0 ? (sliceOf(node, ctx, place) ?? node.value ?? "") : (node.value ?? ""));
    case "mdxFlowExpression":
      return blockRaw(node, ctx, place, "expression");
    case "mdxJsxFlowElement": {
      const info = componentInfo(node, ctx);
      if (!info) return blockRaw(node, ctx, place, "jsx");
      const content = info.spec.hasChildren ? blocks(node, ctx, place) : [];
      return n.component_block.create({ name: node.name, props: info.props }, content);
    }
    default:
      return blockRaw(node, ctx, place, "markdown");
  }
}

function convertListItem(item: MNode, ctx: Ctx, place: Place): PMNode {
  const n = N;
  if (item.type !== "listItem") {
    return n.list_item.create(null, [n.paragraph.create(), convertBlock(item, ctx, place, false)]);
  }
  const content = blocks(item, ctx, place);
  if (content[0]?.type !== n.paragraph) content.unshift(n.paragraph.create());
  const checked = typeof item.checked === "boolean" ? item.checked : null;
  return n.list_item.create({ checked }, content);
}

function convertTable(node: MNode, ctx: Ctx, place: Place): PMNode {
  const n = N;
  const align = Array.isArray(node.align) ? (node.align as Array<string | null>) : [];
  const rows = node.children ?? [];
  const width = Math.max(1, ...rows.map((r) => r.children?.length ?? 0));
  const pmRows = rows.map((row, ri) => {
    const cellType = ri === 0 ? n.table_header : n.table_cell;
    const cells: PMNode[] = [];
    for (let ci = 0; ci < width; ci++) {
      const cell = row.children?.[ci];
      const attrs = { align: align[ci] ?? null };
      cells.push(cellType.create(attrs, cell ? inlines(cell.children ?? [], [], ctx, place) : []));
    }
    return n.table_row.create(null, cells);
  });
  if (pmRows.length === 0) pmRows.push(n.table_row.create(null, n.table_header.create()));
  return n.table.create(null, pmRows);
}

function inlines(children: MNode[], marks: readonly Mark[], ctx: Ctx, place: Place): PMNode[] {
  const out: PMNode[] = [];
  for (const child of children) out.push(...convertInline(child, marks, ctx, place));
  return out;
}

function convertInline(node: MNode, marks: readonly Mark[], ctx: Ctx, place: Place): PMNode[] {
  const n = N;
  const m = M;
  switch (node.type) {
    case "text":
      return text(node.value ?? "", marks);
    case "strong":
      return inlines(node.children ?? [], m.strong.create().addToSet(marks), ctx, place);
    case "emphasis":
      return inlines(node.children ?? [], m.em.create().addToSet(marks), ctx, place);
    case "delete":
      return inlines(node.children ?? [], m.strike.create().addToSet(marks), ctx, place);
    case "inlineCode":
      return text(node.value ?? "", m.code.create().addToSet(marks));
    case "link": {
      const link = m.link.create({ href: String(node.url ?? ""), title: typeof node.title === "string" ? node.title : null });
      return inlines(node.children ?? [], link.addToSet(marks), ctx, place);
    }
    case "image":
      return [
        n.image.create(
          { src: String(node.url ?? ""), alt: typeof node.alt === "string" ? node.alt : "", title: typeof node.title === "string" ? node.title : null },
          null,
          marks,
        ),
      ];
    case "break":
      return [n.hard_break.create(null, null, marks)];
    case "inlineMath":
      return [n.math_inline.create({ tex: node.value ?? "" }, null, marks)];
    case "html":
      return [inlineRaw(node, ctx, place, "html", marks)];
    case "mdxTextExpression":
      return [inlineRaw(node, ctx, place, "expression", marks)];
    case "mdxJsxTextElement": {
      const info = componentInfo(node, ctx);
      if (!info) return [inlineRaw(node, ctx, place, "jsx", marks)];
      const children = info.spec.hasChildren ? innerSliceOf(node, ctx, place) : "";
      return [n.component_inline.create({ name: node.name, props: info.props, children }, null, marks)];
    }
    default:
      return [inlineRaw(node, ctx, place, "markdown", marks)];
  }
}

/** Convert a parsed tree to a PM document plus the source map used for block-preserving serialization. */
export function mdastToDoc(tree: Root, source: string, options: BridgeOptions): { doc: PMNode; sourceMap: BridgeSourceMap } {
  const ctx: Ctx = { source, opts: options, fragment: false };
  const ranges = new WeakMap<PMNode, { start: number; end: number; index: number }>();
  const originals: PMNode[] = [];
  const entries: BridgeSourceMap["entries"] = [];
  const children: PMNode[] = [];
  const kids = tree.children as unknown as MNode[];
  kids.forEach((child, index) => {
    const pm = convertBlock(child, ctx, TOP, index === 0);
    const r = offsets(child);
    const range = r ? { start: r[0], end: r[1], index } : { start: -1, end: -1, index };
    ranges.set(pm, range);
    originals.push(pm);
    entries.push({ ...range, type: pm.type.name });
    children.push(pm);
  });
  // `doc` requires at least one block after optional front matter.
  if (children.length === 0 || (children.length === 1 && children[0]!.type === N.frontmatter)) {
    children.push(N.paragraph.create());
  }
  const doc = N.doc.create(null, children);
  return { doc, sourceMap: { source, ranges, originals, entries } };
}

/** Snippet → PM content, with no source bookkeeping (paste, slash snippets, `insertMarkdown`). */
export function mdastToFragment(tree: Root, source: string, options: BridgeOptions): Fragment {
  const ctx: Ctx = { source, opts: options, fragment: true };
  const nodes = (tree.children as unknown as MNode[]).map((c) => convertBlock(c, ctx, TOP, false));
  return Fragment.fromArray(nodes);
}

/** Document holding the whole source as one raw island (used when parsing fails, so nothing is lost). */
export function rawDoc(source: string): { doc: PMNode; sourceMap: BridgeSourceMap } {
  const island = rawBlock("markdown", source);
  const ranges = new WeakMap<PMNode, { start: number; end: number; index: number }>();
  const range = { start: 0, end: source.length, index: 0 };
  ranges.set(island, range);
  const doc = N.doc.create(null, [island]);
  return { doc, sourceMap: { source, ranges, originals: [island], entries: [{ ...range, type: "raw_block" }] } };
}
