import type { Element, ElementContent, Nodes, Text } from "hast";
import {
  countStrongDirections,
  detectMajorityDirection,
  findAttachedSymbols,
  leadingDirMark,
  type DirectionCounts,
  type TextDirection,
} from "@raasta/core";

const BLOCKS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "td", "th", "dt", "dd",
  "figcaption", "summary", "caption", "details", "section", "aside",
]);
const OPAQUE = new Set(["code", "pre", "kbd", "samp", "var", "script", "style"]);
const URL_TEXT_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)\S+$/i;

function classes(el: Element): string[] {
  const c = el.properties.className;
  if (Array.isArray(c)) return c.map(String);
  return typeof c === "string" ? (c as string).split(" ") : [];
}

function isBlock(el: Element): boolean {
  if (BLOCKS.has(el.tagName)) return true;
  if (el.tagName !== "div") return false;
  const cls = classes(el);
  return cls.some((c) => c === "rst-callout" || c === "rst-callout-title" || c === "rst-component" || c === "rst-component-unknown");
}

function isLtrIsland(el: Element): boolean {
  if (OPAQUE.has(el.tagName)) return true;
  return classes(el).some((c) => c.startsWith("rst-math") || c === "rst-expression" || c.startsWith("katex") || c === "rst-mermaid");
}

function textOf(node: Nodes): string {
  if (node.type === "text") return node.value;
  if ("children" in node) return (node.children as Nodes[]).map(textOf).join("");
  return "";
}

function isUrlLink(el: Element): boolean {
  return el.tagName === "a" && URL_TEXT_RE.test(textOf(el).trim());
}

/** Check for a leading LRM/RLM/ALM on the block's first non-whitespace prose text node. */
function findLeadingDirMark(node: Nodes): { found: boolean; dir: TextDirection | null } {
  if (node.type === "text") {
    const trimmed = node.value.trimStart();
    if (!trimmed) return { found: false, dir: null };
    return { found: true, dir: leadingDirMark(trimmed) };
  }
  if (node.type !== "element" && node.type !== "root") return { found: false, dir: null };
  if (node.type === "element" && (isLtrIsland(node) || isUrlLink(node))) {
    return { found: false, dir: null };
  }
  for (const child of node.children as Nodes[]) {
    if (child.type === "element" && typeof child.properties.dir === "string" && child.properties.dir !== "auto") continue;
    const res = findLeadingDirMark(child);
    if (res.found) return res;
  }
  return { found: false, dir: null };
}

/** Accumulate strong direction counts across all prose text children, skipping LTR islands and URL links. */
function collectStrongCounts(node: Nodes, counts: DirectionCounts): void {
  if (node.type === "text") {
    countStrongDirections(node.value, 0, node.value.length, counts);
    return;
  }
  if (node.type !== "element" && node.type !== "root") return;
  if (node.type === "element" && (isLtrIsland(node) || isUrlLink(node))) return;
  for (const child of node.children as Nodes[]) {
    if (child.type === "element" && typeof child.properties.dir === "string" && child.properties.dir !== "auto") continue;
    collectStrongCounts(child, counts);
  }
}

function blockDirection(el: Element): TextDirection | null {
  if (el.tagName === "li") {
    // Tight items have inline children. Loose items wrap the same label in a paragraph.
    const label: ElementContent[] = [];
    for (const child of el.children) {
      if (child.type === "element") {
        if (child.tagName === "ul" || child.tagName === "ol") break;
        if (isBlock(child)) {
          if (!label.length) return blockDirection(child);
          break;
        }
        if (child.tagName === "input") continue;
      }
      if (child.type === "text" && !child.value.trim()) continue;
      label.push(child);
    }
    el = { ...el, children: label };
  }
  const leading = findLeadingDirMark(el);
  if (leading.dir) return leading.dir;
  const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
  collectStrongCounts(el, counts);
  return detectMajorityDirection(counts) ?? (el.children.some((c) =>
    c.type === "element" && (isLtrIsland(c) || isUrlLink(c))) ? "ltr" : null);
}

// Match the source editor: one English key or a code sample must not reverse a Persian header.
function tableDirection(table: Element): TextDirection | null {
  for (const section of table.children) {
    if (section.type !== "element") continue;
    const rows = section.tagName === "tr" ? [section] : section.children;
    for (const row of rows) {
      if (row.type !== "element" || row.tagName !== "tr") continue;
      const counts: DirectionCounts = { rtl: 0, ltr: 0, first: null };
      for (const cell of row.children) {
        if (cell.type === "element" && (cell.tagName === "th" || cell.tagName === "td")) collectStrongCounts(cell, counts);
      }
      const dir = detectMajorityDirection(counts);
      if (dir) return dir;
    }
  }
  return null;
}

/**
 * Neutral blocks inherit direction from the previous block.
 * Returns the last block direction for chaining.
 */
export function applyDirections(tree: Nodes, fallback: TextDirection): TextDirection {
  let last = fallback;
  const visit = (node: Nodes, tableDir?: TextDirection) => {
    if (node.type !== "element" && node.type !== "root") return;
    if (node.type === "element") {
      const el = node;
      const p = el.properties;
      if (el.tagName === "table") {
        tableDir = p.dir === "rtl" || p.dir === "ltr" ? p.dir : tableDirection(el) ?? last;
        p.dir = last = tableDir;
      } else if (el.tagName === "pre" || el.tagName === "code") {
        p.dir = "ltr";
      } else if (el.tagName === "a" && p.dir == null && URL_TEXT_RE.test(textOf(el).trim())) {
        p.dir = "ltr";
      } else if (isBlock(el)) {
        if (tableDir && (el.tagName === "td" || el.tagName === "th")) last = tableDir;
        if (p.dir === "rtl" || p.dir === "ltr") {
          last = p.dir;
        } else {
          const d = blockDirection(el);
          if (d) last = d;
          p.dir = d ?? last;
        }
      }
      if (isLtrIsland(el)) return;
    }
    for (const child of node.children as ElementContent[]) visit(child, tableDir);
    if (node.type === "element" && node.tagName === "table" && tableDir) last = tableDir;
    // Nested content must not change the fallback direction of the next sibling item.
    if (node.type === "element" && node.tagName === "li") last = node.properties.dir as TextDirection;
  };
  visit(tree);
  return last;
}

const FLOWING = new Set(["em", "strong", "del", "s", "b", "i", "u", "ins", "mark", "sub", "sup", "small", "span", "q", "cite", "abbr"]);
const NOT_INLINE = new Set(["ul", "ol", "table", "div", "hr", "br"]);

/** Wrap symbols that belong to a word of the other direction, so CSS can keep them beside it. Safe to repeat. */
export function wrapAttachedSymbols(tree: Nodes): void {
  if (tree.type !== "element" && tree.type !== "root") return;
  const dir = tree.type === "element" && isBlock(tree) ? tree.properties.dir : undefined;
  if (dir === "rtl" || dir === "ltr") wrapInline(tree as Element, dir);
  for (const child of tree.children as Nodes[]) wrapAttachedSymbols(child);
}

function wrapInline(container: Element, dir: TextDirection): void {
  let text = "";
  const parts: Array<{ node: Text; parent: Element; from: number }> = [];
  const walk = (parent: Element) => {
    for (const child of parent.children) {
      if (child.type === "text") {
        if (!classes(parent).some((c) => c.startsWith("rst-attached-"))) parts.push({ node: child, parent, from: text.length });
        text += child.value;
      } else if (child.type !== "element") {
        continue;
      } else if (isBlock(child) || NOT_INLINE.has(child.tagName)) {
        text += "\n";
      } else if (FLOWING.has(child.tagName) && child.properties.dir == null && !isLtrIsland(child)) {
        walk(child);
      } else {
        // Code, math, images and links are separate runs, so nothing attaches across them.
        text += "\ufffc";
        if (child.tagName === "a" && child.properties.dir == null) wrapInline(child, dir);
      }
    }
  };
  walk(container);

  const found = findAttachedSymbols(text, dir);
  if (!found.length) return;
  for (const { node, parent, from } of parts) {
    const pieces: ElementContent[] = [];
    let end = 0;
    for (const r of found) {
      const start = Math.max(r.from - from, 0);
      const stop = Math.min(r.to - from, node.value.length);
      if (stop <= start) continue;
      if (start > end) pieces.push({ type: "text", value: node.value.slice(end, start) });
      pieces.push({
        type: "element",
        tagName: "span",
        properties: { className: [`rst-attached-${r.dir}`] },
        children: [{ type: "text", value: node.value.slice(start, stop) }],
      });
      end = stop;
    }
    if (!pieces.length) continue;
    if (end < node.value.length) pieces.push({ type: "text", value: node.value.slice(end) });
    parent.children.splice(parent.children.indexOf(node), 1, ...pieces);
  }
}
