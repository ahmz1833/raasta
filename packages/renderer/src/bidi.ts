import type { Element, ElementContent, Nodes } from "hast";
import { detectDirection, type TextDirection } from "@raasta/core";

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
  return classes(el).some((c) => c.startsWith("rst-math") || c === "rst-expression" || c.startsWith("katex"));
}

function textOf(node: Nodes): string {
  if (node.type === "text") return node.value;
  if ("children" in node) return (node.children as Nodes[]).map(textOf).join("");
  return "";
}

/** First strong direction of an element's text, skipping LTR islands and explicit-dir children. */
function firstStrong(node: Nodes): TextDirection | null {
  if (node.type === "text") return detectDirection(node.value);
  if (node.type !== "element" && node.type !== "root") return null;
  if (node.type === "element") {
    if (isLtrIsland(node)) return null;
  }
  for (const child of node.children as Nodes[]) {
    if (child.type === "element" && typeof child.properties.dir === "string" && child.properties.dir !== "auto") continue;
    const d = firstStrong(child);
    if (d) return d;
  }
  return null;
}

/**
 * Give every text block an explicit `dir` from its first strong character (falling back to the
 * previous block), and isolate LTR inline runs. Returns the last block direction for chaining.
 */
export function applyDirections(tree: Nodes, fallback: TextDirection): TextDirection {
  let last = fallback;
  const visit = (node: Nodes) => {
    if (node.type !== "element" && node.type !== "root") return;
    if (node.type === "element") {
      const el = node;
      const p = el.properties;
      if (el.tagName === "pre" || el.tagName === "code") {
        p.dir = "ltr";
      } else if (el.tagName === "a" && p.dir == null && URL_TEXT_RE.test(textOf(el).trim())) {
        p.dir = "ltr";
      } else if (isBlock(el)) {
        if (p.dir === "rtl" || p.dir === "ltr") {
          last = p.dir;
        } else {
          const d = firstStrong(el);
          if (d) last = d;
          p.dir = d ?? last;
        }
      }
      if (isLtrIsland(el)) return;
    }
    for (const child of node.children as ElementContent[]) visit(child);
  };
  visit(tree);
  return last;
}
