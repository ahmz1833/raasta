import katex from "katex";
import type { ElementContent } from "hast";
import { fromHtml } from "hast-util-from-html";

const cache = new Map<string, ElementContent[]>();
const CACHE_LIMIT = 800;

/** KaTeX output as hast. Trusted (KaTeX escapes its input and `trust` stays off), so it is inserted after sanitization. */
export function renderMath(tex: string, display: boolean): ElementContent[] {
  const key = (display ? "D" : "I") + tex;
  const hit = cache.get(key);
  if (hit) return structuredClone(hit);
  let html: string;
  try {
    html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      output: "htmlAndMathml",
    });
  } catch {
    html = "";
  }
  const nodes = (html
    ? fromHtml(html, { fragment: true }).children
    : [{ type: "element", tagName: "code", properties: { className: ["rst-math-error"] }, children: [{ type: "text", value: tex }] }]) as ElementContent[];
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, nodes);
  return structuredClone(nodes);
}
