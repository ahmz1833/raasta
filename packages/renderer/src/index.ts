/**
 * Safe standalone MDX renderer. `renderToHtml` needs no DOM (SSR on host websites).
 * Pipeline: parse → mdast→hast (custom handlers) → sanitize (allowlist) → bidi `dir` →
 * trusted fill-ins (KaTeX, string component renders) → HTML / DOM (+ component mounting).
 */
import type { Root } from "mdast";
import type { Root as HastRoot } from "hast";
import { toHtml } from "hast-util-to-html";
import { resolveRenderContext, type RenderOptions } from "./options.js";
import { buildHast, newState, parseInput, wrap, type ComponentHandler } from "./render.js";
import { wrapAttachedSymbols } from "./bidi.js";
import { hastToFragment, hydrate } from "./dom.js";

export { MERMAID_STYLES, type MermaidStyle } from "@raasta/core";
export { calloutAppearance } from "./callout-style.js";
export type { RenderOptions } from "./options.js";
export { bindPreviewLinks, findHeading, renderedHeadings, scrollToAnchor } from "./headings.js";
export { createPreview, type PreviewHandle } from "./preview.js";
export { createDiff, renderDiffToHtml, type DiffHandle, type DiffInput, type DiffOptions, type DiffSummary } from "./diff-view.js";
export { codeCopyCss, createCodeCopyButton } from "./code-copy.js";
export { blockSpacing, listMarkerCss, orderedMarkerDigits } from "./lists.js";
export { rendererCss, buildRendererCss, katexCss, KATEX_FONTS_CDN } from "./css.js";
export {
  renderMermaidSvg,
  mountMermaidDiagram,
  sanitizeMermaidSvg,
  type MermaidRenderOptions,
  type MermaidMountOptions,
} from "./mermaid.js";
export { isSafeUrl } from "./sanitize.js";

export function toHast(input: string | Root, options?: RenderOptions, handleComponent?: ComponentHandler): HastRoot {
  const ctx = resolveRenderContext(options);
  const state = newState(ctx);
  state.handleComponent = handleComponent;
  const { tree } = buildHast(parseInput(input, ctx), ctx, "html", ctx.dir, state);
  wrapAttachedSymbols(tree);
  return wrap(tree, ctx);
}

export function renderToHtml(input: string | Root, options?: RenderOptions): string {
  return toHtml(toHast(input, options));
}

export function renderToDom(input: string | Root, options?: RenderOptions, doc: Document = globalThis.document): DocumentFragment {
  if (!doc) throw new Error("[raasta] renderToDom needs a Document; use renderToHtml on the server");
  const ctx = resolveRenderContext(options);
  const { tree, state } = buildHast(parseInput(input, ctx), ctx, "dom");
  const frag = hastToFragment(wrap(tree, ctx), doc);
  hydrate(frag, state, doc);
  return frag;
}
