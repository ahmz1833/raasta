import type { Root } from "mdast";
import type { Mark, Node as PMNode } from "prosemirror-model";
import { writeJsxAttributes, type MdxPipeline, type PropValue } from "@raasta/core";
import type { BridgeOptions, MNode } from "./types.js";

export interface ToMdastOptions extends BridgeOptions {
  /**
   * Emit raw islands as `html` nodes, which every serializer prints verbatim.
   * The default re-parses islands into their semantic mdast form.
   */
  verbatimRaw?: boolean;
}

const calloutSupport = new WeakMap<MdxPipeline, boolean>();

/** Whether this pipeline can serialize `callout` nodes itself (core lifts/lowers them). */
export function pipelineSupportsCallout(pipeline: MdxPipeline): boolean {
  let ok = calloutSupport.get(pipeline);
  if (ok === undefined) {
    try {
      const out = pipeline.serialize({
        type: "root",
        children: [{ type: "callout", kind: "note", title: null, fold: null, children: [{ type: "paragraph", children: [{ type: "text", value: "x" }] }] }],
      } as unknown as Root);
      ok = out.includes("[!note]");
    } catch {
      ok = false;
    }
    calloutSupport.set(pipeline, ok);
  }
  return ok;
}

function parseChildren(markdown: string, opts: ToMdastOptions): MNode[] | null {
  if (!markdown) return [];
  try {
    const r = opts.pipeline.parse(markdown);
    return r.tree ? (stripPositions(r.tree.children as unknown as MNode[]) as MNode[]) : null;
  } catch {
    return null;
  }
}

function stripPositions(nodes: MNode[]): MNode[] {
  return nodes.map((n) => {
    const { position: _p, ...rest } = n;
    if (rest.children) rest.children = stripPositions(rest.children);
    return rest as MNode;
  });
}

function parseInline(markdown: string, opts: ToMdastOptions): MNode[] | null {
  const kids = parseChildren(markdown, opts);
  if (!kids) return null;
  if (kids.length === 0) return [];
  if (kids.length === 1 && kids[0]!.type === "paragraph") return kids[0]!.children ?? [];
  return null;
}

function rawToMdast(format: string, value: string, inline: boolean, opts: ToMdastOptions): MNode[] {
  if (opts.verbatimRaw || format === "html") return [{ type: "html", value }];
  if (format === "esm" && !inline) return [{ type: "mdxjsEsm", value }];
  if (format === "expression") {
    const m = /^\{([\s\S]*)\}$/.exec(value.trim());
    if (m) return [{ type: inline ? "mdxTextExpression" : "mdxFlowExpression", value: m[1] }];
  }
  const parsed = inline ? parseInline(value, opts) : parseChildren(value, opts);
  return parsed && parsed.length ? parsed : [{ type: "html", value }];
}

function attributes(name: string, props: Record<string, PropValue>, opts: ToMdastOptions) {
  const spec = opts.registry.get(name);
  return writeJsxAttributes(props ?? {}, spec) as unknown as MNode[];
}

function blocksOf(node: PMNode, opts: ToMdastOptions): MNode[] {
  const out: MNode[] = [];
  node.forEach((child) => out.push(...blockToMdast(child, opts)));
  return out;
}

function listItem(item: PMNode, spread: boolean, opts: ToMdastOptions): MNode {
  return {
    type: "listItem",
    spread,
    checked: item.attrs.checked ?? null,
    children: blocksOf(item, opts),
  };
}

/** One PM block → zero (empty paragraph) or more mdast flow nodes. */
export function blockToMdast(node: PMNode, opts: ToMdastOptions): MNode[] {
  const a = node.attrs;
  switch (node.type.name) {
    case "paragraph": {
      // Markdown cannot represent an empty paragraph.
      if (node.content.size === 0) return [];
      return [{ type: "paragraph", children: inlineToMdast(node, opts) }];
    }
    case "heading":
      return [{ type: "heading", depth: a.level, children: inlineToMdast(node, opts) }];
    case "blockquote":
      return [{ type: "blockquote", children: blocksOf(node, opts) }];
    case "callout":
      return [calloutToMdast(node, opts)];
    case "horizontal_rule":
      return [{ type: "thematicBreak" }];
    case "code_block":
      return [{ type: "code", lang: a.lang || null, meta: a.meta || null, value: node.textContent }];
    case "math_block":
      return [{ type: "math", meta: a.meta || null, value: node.textContent }];
    case "raw_block":
      return rawToMdast(a.format, node.textContent, false, opts);
    case "frontmatter":
      return [{ type: "yaml", value: node.textContent }];
    case "component_block":
      return [
        {
          type: "mdxJsxFlowElement",
          name: a.name,
          attributes: attributes(a.name, a.props, opts),
          children: blocksOf(node, opts),
        },
      ];
    case "bullet_list":
    case "ordered_list": {
      const spread = !a.tight;
      const items: MNode[] = [];
      node.forEach((item) => items.push(listItem(item, spread, opts)));
      const ordered = node.type.name === "ordered_list";
      return [{ type: "list", ordered, start: ordered ? a.order : null, spread, children: items }];
    }
    case "list_item":
      return [{ type: "list", ordered: false, start: null, spread: false, children: [listItem(node, false, opts)] }];
    case "table":
      return [tableToMdast(node, opts)];
    case "table_row":
    case "table_cell":
    case "table_header":
      return [tableToMdast(node, opts)];
    default:
      if (node.isTextblock) return [{ type: "paragraph", children: inlineToMdast(node, opts) }];
      if (node.isInline) return [{ type: "paragraph", children: inlineNodesToMdast([node], opts) }];
      return blocksOf(node, opts);
  }
}

function calloutToMdast(node: PMNode, opts: ToMdastOptions): MNode {
  const a = node.attrs;
  const children = blocksOf(node, opts);
  if (pipelineSupportsCallout(opts.pipeline)) {
    return { type: "callout", kind: a.kind, title: a.title ?? null, fold: a.fold ?? null, children };
  }
  // Lower to the Obsidian blockquote form; the marker is printed verbatim so `[` is not escaped.
  const marker: MNode = { type: "html", value: `[!${a.kind}]${a.fold ?? ""}${a.title ? ` ${a.title}` : ""}` };
  const first = children[0];
  if (first?.type === "paragraph") {
    first.children = [marker, { type: "text", value: "\n" }, ...(first.children ?? [])];
  } else {
    children.unshift({ type: "paragraph", children: [marker] });
  }
  return { type: "blockquote", children };
}

function tableToMdast(node: PMNode, opts: ToMdastOptions): MNode {
  const rows: PMNode[] = [];
  if (node.type.name === "table") node.forEach((r) => rows.push(r));
  else if (node.type.name === "table_row") rows.push(node);
  else rows.push(node.type.schema.nodes.table_row!.create(null, node));
  const align: Array<string | null> = [];
  rows[0]?.forEach((cell) => align.push(cell.attrs.align ?? null));
  return {
    type: "table",
    align,
    children: rows.map((row) => {
      const cells: MNode[] = [];
      row.forEach((cell) => cells.push({ type: "tableCell", children: inlineToMdast(cell, opts) }));
      return { type: "tableRow", children: cells };
    }),
  };
}

function markNode(mark: Mark): MNode {
  switch (mark.type.name) {
    case "strong":
      return { type: "strong", children: [] };
    case "em":
      return { type: "emphasis", children: [] };
    case "strike":
      return { type: "delete", children: [] };
    case "link":
      return { type: "link", url: mark.attrs.href ?? "", title: mark.attrs.title ?? null, children: [] };
    default:
      return { type: "emphasis", children: [] };
  }
}

function leafToMdast(node: PMNode, opts: ToMdastOptions): MNode[] {
  const a = node.attrs;
  switch (node.type.name) {
    case "text": {
      const value = node.text ?? "";
      if (node.marks.some((m) => m.type.name === "code")) return [{ type: "inlineCode", value }];
      return [{ type: "text", value }];
    }
    case "hard_break":
      return [{ type: "break" }];
    case "image":
      return [{ type: "image", url: a.src ?? "", alt: a.alt ?? "", title: a.title ?? null }];
    case "math_inline":
      return [{ type: "inlineMath", value: a.tex ?? "" }];
    case "raw_inline":
      return rawToMdast(a.format, a.value ?? "", true, opts);
    case "component_inline": {
      const source: string = a.children ?? "";
      const verbatim: MNode[] = [{ type: "html", value: source }];
      const children = !source ? [] : opts.verbatimRaw ? verbatim : (parseInline(source, opts) ?? verbatim);
      return [{ type: "mdxJsxTextElement", name: a.name, attributes: attributes(a.name, a.props, opts), children }];
    }
    default:
      return node.textContent ? [{ type: "text", value: node.textContent }] : [];
  }
}

/** Inline content with PM marks → nested mdast phrasing nodes. */
export function inlineToMdast(parent: PMNode, opts: ToMdastOptions): MNode[] {
  const nodes: PMNode[] = [];
  parent.forEach((c) => nodes.push(c));
  return inlineNodesToMdast(nodes, opts);
}

function inlineNodesToMdast(nodes: PMNode[], opts: ToMdastOptions): MNode[] {
  const root: MNode[] = [];
  const stack: Array<{ mark: Mark; node: MNode }> = [];
  const current = () => (stack.length ? stack[stack.length - 1]!.node.children! : root);
  for (const child of nodes) {
    const marks = child.marks.filter((m) => m.type.name !== "code");
    // Keep the longest open prefix whose marks the child still carries (order-insensitive).
    let keep = 0;
    while (keep < stack.length && stack[keep]!.mark.isInSet(marks)) keep++;
    stack.length = keep;
    const open = new Set(stack.map((s) => s.mark));
    for (const mark of marks) {
      if ([...open].some((o) => o.eq(mark))) continue;
      const n = markNode(mark);
      current().push(n);
      stack.push({ mark, node: n });
    }
    current().push(...leafToMdast(child, opts));
  }
  return mergeAdjacentText(root);
}

function mergeAdjacentText(nodes: MNode[]): MNode[] {
  const out: MNode[] = [];
  for (const n of nodes) {
    const prev = out[out.length - 1];
    if (prev && prev.type === "text" && n.type === "text") prev.value = `${prev.value ?? ""}${n.value ?? ""}`;
    else {
      if (n.children) n.children = mergeAdjacentText(n.children);
      out.push(n);
    }
  }
  return out;
}

/** Whole document → mdast. Raw islands are re-parsed into semantic nodes unless `verbatimRaw`. */
export function docToMdast(doc: PMNode, options: BridgeOptions & { verbatimRaw?: boolean }): Root {
  return { type: "root", children: blocksOf(doc, options) } as unknown as Root;
}
