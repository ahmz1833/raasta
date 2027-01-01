import { codeTokenCss } from "@raasta/core/code";
import { DIFF_CSS } from "./diff-css.js";
import { codeCopyCss } from "./code-copy.js";
import { blockSpacing, listMarkerCss } from "./lists.js";
import { KATEX_CSS_TEMPLATE, KATEX_VERSION } from "./katex-css.js";
import { KATEX_FONT_URLS } from "./katex-fonts.js";

/** Opt-in CDN location (`katexCss(KATEX_FONTS_CDN)`); the default is the fonts bundled with this package. */
export const KATEX_FONTS_CDN = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/fonts`;

/**
 * KaTeX's stylesheet. Fonts resolve to:
 * - `undefined` (default): the woff2 files shipped in `@raasta/renderer/assets`, so nothing is fetched
 *   from a third party (offline, CSP `font-src 'self'`, VS Code webviews with a local resource root);
 * - a string: `<base>/<FontName>.woff2`, for hosts that serve the fonts themselves;
 * - `false`: no `@font-face` rules (the host ships them, or relies on installed fonts).
 */
export function katexCss(fontBaseUrl?: string | false): string {
  if (fontBaseUrl === false) return KATEX_CSS_TEMPLATE.replace(/@font-face\{[^}]*\}/g, "");
  if (fontBaseUrl === undefined) {
    return KATEX_CSS_TEMPLATE.replace(
      /__KATEX_FONTS__\/([\w-]+)\.woff2/g,
      (m, name: string) => KATEX_FONT_URLS[name] ?? m,
    );
  }
  return KATEX_CSS_TEMPLATE.replace(/__KATEX_FONTS__/g, fontBaseUrl.replace(/\/+$/, ""));
}

const CONTENT_CSS = /* css */ `
.rst-content {
  --_fg: var(--rst-fg, #1f2328);
  --_muted: var(--rst-fg-muted, #656d76);
  --_border: var(--rst-border, #d8dee4);
  --_surface: var(--rst-surface, #f6f8fa);
  --_accent: var(--rst-accent, #0b7285);
  --_code-bg: var(--rst-code-bg, rgba(127, 127, 127, 0.12));
  --_radius: var(--rst-radius, 8px);
  --_sans: var(--rst-font-sans, "Vazirmatn", "Vazir", "Noto Sans Arabic", "Segoe UI", Tahoma, system-ui, sans-serif);
  --_code: var(--rst-font-mono, "JetBrains Mono", "Fira Code", ui-monospace, monospace);
  --_mono: var(--rst-content-font-mono, var(--_code)), var(--_code);
  color: var(--_fg);
  font-family: var(--rst-content-font, var(--_sans)), var(--_sans);
  font-size: calc(var(--rst-font-size, 1rem) * var(--rst-zoom, 1));
  line-height: calc(var(--rst-line-height, 1.9) * var(--rst-line-spacing, 1));
  overflow-wrap: break-word;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  max-width: var(--rst-content-max-width, none);
  margin-inline: auto;
}
.rst-content p { margin-block: ${blockSpacing("0.95em", "0.85em")}; }
.rst-content dl, .rst-content figure, .rst-content details { margin-block: ${blockSpacing("1.25em", "1em")}; }
.rst-content .rst-code-block, .rst-content pre, .rst-content table, .rst-content .rst-table-frame, .rst-content .rst-math-display,
.rst-content .rst-component, .rst-content .rst-mermaid { margin-block: ${blockSpacing("1.5em", "1.15em")}; }
.rst-content [dir] { unicode-bidi: isolate; }
/* In a layer, !important also beats the unlayered !important rules of browser extensions that force a direction. */
.rst-content [dir="rtl"] { direction: rtl !important; }
.rst-content :is([dir="ltr"], code, .katex) { direction: ltr !important; }
.rst-content p, .rst-content li, .rst-content td, .rst-content th,
.rst-content h1, .rst-content h2, .rst-content h3, .rst-content h4, .rst-content h5, .rst-content h6 {
  text-align: start;
}

.rst-content p[data-rst-justify]:not(:where(.rst-content table *)) { text-align: justify; text-align-last: start; }

/* headings */
.rst-content h1, .rst-content h2, .rst-content h3,
.rst-content h4, .rst-content h5, .rst-content h6 {
  font-weight: 700;
  line-height: 1.45;
  letter-spacing: 0;
  scroll-margin-block-start: 1rem;
}
.rst-content h1 { font-size: 1.9em; font-weight: 800; margin-block: ${blockSpacing("2.1em", "0.9em")}; }
.rst-content h2 { font-size: 1.5em; padding-block-end: 0.25em; border-block-end: 1px solid var(--_border); margin-block: ${blockSpacing("1.9em", "0.8em")}; }
.rst-content h3 { font-size: 1.25em; margin-block: ${blockSpacing("1.65em", "0.7em")}; }
.rst-content h4 { font-size: 1.1em; margin-block: ${blockSpacing("1.45em", "0.6em")}; }
.rst-content h5 { font-size: 1em; margin-block: ${blockSpacing("1.3em", "0.55em")}; }
.rst-content h6 { font-size: 0.92em; color: var(--_muted); margin-block: ${blockSpacing("1.3em", "0.55em")}; }
.rst-content :is(h1, h2, h3, h4, h5, h6)[dir="ltr"] { letter-spacing: -0.01em; }

/* inline */
.rst-content a { color: var(--_accent); text-decoration: underline; text-decoration-thickness: 0.06em; text-underline-offset: 0.25em; }
.rst-content a:hover { text-decoration-thickness: 0.12em; }
.rst-content strong, .rst-content b { font-weight: 700; }
.rst-content em, .rst-content i { font-style: italic; }
.rst-content :is(em, i):lang(fa), .rst-content[lang="fa"] :is(em, i) { font-style: normal; font-weight: 500; color: color-mix(in srgb, var(--_fg) 80%, var(--_accent)); }
.rst-content del, .rst-content s { text-decoration-thickness: 0.08em; color: var(--_muted); }
.rst-content mark { background: color-mix(in srgb, var(--rst-warning, #f59f00) 30%, transparent); color: inherit; padding-inline: 0.15em; border-radius: 3px; }
.rst-content kbd {
  font-family: var(--_mono);
  font-size: 0.8em; padding: 0.1em 0.4em; border: 1px solid var(--_border);
  border-block-end-width: 2px; border-radius: 4px; background: var(--_surface);
}
.rst-content code {
  font-family: var(--_mono);
  font-size: 0.86em;
  background: var(--_code-bg);
  padding: 0.12em 0.38em;
  border-radius: 5px;
  unicode-bidi: isolate;
  direction: ltr;
  white-space: break-spaces;
  overflow-wrap: anywhere;
}
.rst-content a[dir="ltr"] { unicode-bidi: isolate; }
/* Generated marks take part in bidi layout but are never selected or copied. */
.rst-content .rst-attached-ltr::before, .rst-content .rst-attached-ltr::after { content: "\\200e"; }
.rst-content .rst-attached-rtl::before, .rst-content .rst-attached-rtl::after { content: "\\200f"; }
.rst-content sup, .rst-content sub { line-height: 0; }
.rst-content img { max-width: 100%; height: auto; border-radius: var(--_radius); vertical-align: middle; }
.rst-content p > img:only-child { display: block; margin-inline: auto; }
.rst-content hr { border: 0; height: 1px; background: var(--_border); margin-block: ${blockSpacing("2.1em", "1.8em")}; }

/* lists */
.rst-content ul, .rst-content ol { padding-inline: 0; margin-block: ${blockSpacing("1.1em", "0.95em")}; }
${listMarkerCss(".rst-content")}
.rst-content li { margin-block: 0; }
.rst-content li + li { margin-block-start: ${blockSpacing("0.45em")}; }
.rst-content li > p { margin-block: ${blockSpacing("0.45em", "0.35em")}; }
.rst-content li > :first-child { margin-block-start: 0; }
.rst-content li > :last-child { margin-block-end: 0; }
.rst-content ul ul, .rst-content ol ol, .rst-content ul ol, .rst-content ol ul { margin-block: ${blockSpacing("0.45em", "0.25em")}; }
.rst-content .task-list-item { position: relative; list-style: none; }
.rst-content .task-list-item input[type="checkbox"] {
  position: absolute; inset-inline-end: calc(100% + 0.45em); inset-block-start: 0.5lh;
  transform: translateY(-50%); font: inherit; inline-size: 0.9em; block-size: 0.9em; margin: 0; accent-color: var(--_accent);
}

/* blockquote */
.rst-content blockquote {
  margin-block: ${blockSpacing("1.35em", "1.1em")};
  margin-inline: 0;
  padding: 0.2em 1em;
  border-inline-start: 4px solid var(--_border);
  color: var(--_muted);
}
.rst-content blockquote > :first-child { margin-block-start: 0; }
.rst-content blockquote > :last-child { margin-block-end: 0; }

/* callouts */
.rst-content .rst-callout {
  --_c: var(--rst-accent, #1c7ed6);
  margin-block: ${blockSpacing("1.4em", "1.1em")};
  border: 1px solid color-mix(in srgb, var(--_c) 35%, transparent);
  border-inline-start: 4px solid var(--_c);
  background: color-mix(in srgb, var(--_c) 8%, transparent);
  border-radius: var(--_radius);
  padding: 0.7em 1em;
}
.rst-content .rst-callout-title { font-weight: 700; color: var(--_c); display: flex; align-items: center; gap: 0.45em; margin-block-end: 0.3em; }
.rst-content .rst-callout-title::before {
  content: ""; inline-size: 1.05em; block-size: 1.05em; flex: none;
  background: currentColor;
  -webkit-mask: var(--_icon) center / contain no-repeat; mask: var(--_icon) center / contain no-repeat;
  --_icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 11v5M12 8h.01'/%3E%3C/svg%3E");
}
.rst-content summary.rst-callout-title { cursor: pointer; list-style: none; }
.rst-content summary.rst-callout-title::-webkit-details-marker { display: none; }
.rst-content details.rst-callout > summary.rst-callout-title::after {
  content: "";
  flex: none;
  inline-size: 0.52em;
  block-size: 0.52em;
  margin-inline: auto 0.25em;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
}
.rst-content details.rst-callout:not([open]) > summary.rst-callout-title[dir="rtl"]::after { transform: rotate(135deg); }
.rst-content details.rst-callout[open] > summary.rst-callout-title::after { transform: rotate(45deg); }
.rst-content details.rst-callout:not([open]) > summary.rst-callout-title { margin-block-end: 0; }
.rst-content details.rst-callout > summary:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
@media (prefers-reduced-motion: no-preference) {
  .rst-content details.rst-callout > summary.rst-callout-title::after { transition: transform 160ms ease-out; }
  .rst-content details.rst-callout > summary.rst-callout-title { transition: margin-block-end 180ms ease; }
  .rst-content details.rst-callout::details-content {
    display: grid; grid-template-rows: 0fr;
    transition: grid-template-rows 180ms ease, content-visibility 180ms allow-discrete;
  }
  .rst-content details.rst-callout[open]::details-content { grid-template-rows: 1fr; }
  .rst-content details.rst-callout > .rst-callout-body { min-height: 0; overflow: clip; transition: opacity 160ms ease; }
  .rst-content details.rst-callout:not([open]) > .rst-callout-body { opacity: 0; }
}
.rst-content .rst-callout-body > :first-child { margin-block-start: 0; }
.rst-content .rst-callout-body > :last-child { margin-block-end: 0; }
.rst-content .rst-callout:is([data-callout="tip"], [data-callout="hint"], [data-callout="success"], [data-callout="check"], [data-callout="done"]) { --_c: var(--rst-success, #2f9e44); }
.rst-content .rst-callout:is([data-callout="warning"], [data-callout="caution"], [data-callout="attention"]) { --_c: var(--rst-warning, #e8590c); }
.rst-content .rst-callout:is([data-callout="danger"], [data-callout="error"], [data-callout="bug"], [data-callout="failure"], [data-callout="fail"]) { --_c: var(--rst-danger, #e03131); }
.rst-content .rst-callout:is([data-callout="important"], [data-callout="abstract"], [data-callout="summary"], [data-callout="example"]) { --_c: #7048e8; }
.rst-content .rst-callout:is([data-callout="quote"], [data-callout="cite"]) { --_c: var(--rst-fg-muted, #868e96); }
.rst-content .rst-callout:is([data-callout="question"], [data-callout="faq"], [data-callout="help"]) { --_c: #f08c00; }
.rst-content .rst-callout:is([data-callout="warning"], [data-callout="caution"], [data-callout="danger"], [data-callout="error"]) .rst-callout-title::before {
  --_icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3 2 20h20L12 3z'/%3E%3Cpath d='M12 10v4M12 17h.01'/%3E%3C/svg%3E");
}
.rst-content .rst-callout:is([data-callout="tip"], [data-callout="hint"]) .rst-callout-title::before {
  --_icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'/%3E%3C/svg%3E");
}

/* code */
.rst-content .rst-code-block, .rst-content pre {
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  direction: ltr;
  unicode-bidi: isolate;
  text-align: left;
  background: var(--_code-bg);
  border: 1px solid color-mix(in srgb, var(--_border) 60%, transparent);
  border-radius: var(--_radius);
}
.rst-content .rst-code-block { overflow: hidden; }
.rst-content .rst-code-header {
  display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0.625rem 0.25rem 1rem;
  font: 0.8125rem/1.6 var(--rst-font-sans, system-ui, sans-serif); color: var(--_muted);
  border-block-end: 1px solid var(--_border); user-select: none;
}
.rst-content .rst-code-header:empty { display: none; }
.rst-content .rst-code-language { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: isolate; }
${codeCopyCss(".rst-content")}
.rst-content .rst-code-block > pre { margin: 0; background: none; border: 0; border-radius: 0; }
.rst-content pre {
  font-family: var(--_mono);
  font-size: 0.875em;
  line-height: 1.6;
  padding: 0.875rem 1rem;
  overflow: auto;
  tab-size: 2;
}
.rst-content pre code[data-rst-scheme="dark"] { color-scheme: dark; }
.rst-content pre code[data-rst-scheme="light"] { color-scheme: light; }
${codeTokenCss(".rst-content pre code")}
.rst-content pre code {
  display: block; direction: ltr; unicode-bidi: isolate; text-align: left;
  background: none; border: 0; padding: 0; font: inherit; border-radius: 0;
  overflow-wrap: normal; word-break: normal; white-space: pre;
}

/* tables */
.rst-content table {
  display: block;
  max-inline-size: 100%;
  inline-size: max-content;
  margin-inline: 0 auto;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  border-collapse: collapse;
  border-spacing: 0;
  font-size: 0.95em;
  line-height: 1.7;
}
.rst-content .rst-table-frame > table { margin-block: 0; }
.rst-content .rst-table-scroll:not([hidden]) {
  display: block;
  appearance: none;
  inline-size: 100%;
  block-size: 20px;
  margin: 0;
  padding: 0;
  border: none;
  background: linear-gradient(var(--_border), var(--_border)) center / 100% 6px no-repeat;
  cursor: pointer;
}
.rst-content .rst-table-scroll:focus-visible { outline: 2px solid var(--_accent); outline-offset: 1px; }
.rst-content .rst-table-scroll::-webkit-slider-thumb {
  appearance: none; inline-size: max(28px, var(--_rst-thumb)); block-size: 8px;
  border-radius: 6px; background: var(--_muted);
}
.rst-content .rst-table-scroll::-moz-range-thumb {
  inline-size: max(28px, var(--_rst-thumb)); block-size: 8px;
  border: none; border-radius: 6px; background: var(--_muted);
}
.rst-content .rst-table-scroll::-moz-range-track { background: transparent; }
.rst-content .rst-table-scroll:is(:hover, :focus-visible) { --_muted: var(--_accent); }
.rst-content table::-webkit-scrollbar { height: 12px; }
.rst-content table::-webkit-scrollbar-track { background: var(--_surface); }
.rst-content table::-webkit-scrollbar-thumb { background: var(--_muted); border: 2px solid var(--_surface); border-radius: 6px; }
@supports not selector(::-webkit-scrollbar) {
  .rst-content table { scrollbar-color: var(--_muted) var(--_surface); }
}
.rst-content th, .rst-content td { border: 1px solid var(--_border); padding: 0.4em 0.75em; vertical-align: top; }
.rst-content th { background: var(--_surface); font-weight: 700; }
.rst-content tbody tr:nth-child(2n) { background: color-mix(in srgb, var(--_surface) 55%, transparent); }
.rst-content :is(td, th)[dir="ltr"]:not([align]) { text-align: left; }
.rst-content :is(td, th)[dir="rtl"]:not([align]) { text-align: right; }
.rst-content :is(td, th)[align="center"] { text-align: center; }
.rst-content :is(td, th)[align="left"] { text-align: left; }
.rst-content :is(td, th)[align="right"] { text-align: right; }

/* math */
.rst-content .rst-math-display { direction: ltr; overflow-x: auto; overflow-y: hidden; padding-block: 0.25em; }
.rst-content .rst-math-display .katex-display { margin: 0; }
.rst-content .rst-math-inline { unicode-bidi: isolate; direction: ltr; }
.rst-content .katex { font-size: 1.12em; direction: ltr; unicode-bidi: isolate; }
.rst-content .katex-display > .katex { font-size: 1.18em; }
.rst-content .katex .katex-mathml { position: absolute; clip: rect(1px, 1px, 1px, 1px); }
.rst-content .katex-error, .rst-content .rst-math-error { color: var(--rst-danger, #e03131); font-family: var(--_mono); font-size: 0.86em; }

/* mermaid */
.rst-content .rst-mermaid {
  direction: ltr;
  text-align: center;
  overflow-x: auto;
  padding: 0.85em 1em;
  border: 1px solid color-mix(in srgb, var(--_border) 75%, transparent);
  border-radius: var(--_radius);
  background: var(--_surface);
}
.rst-content .rst-mermaid svg {
  max-width: 100%;
  height: auto;
  display: inline-block;
  vertical-align: middle;
}
.rst-content .rst-mermaid-fallback {
  margin: 0;
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
}
.rst-content .rst-mermaid-loading {
  padding: 0.75em 0.5em;
  font-size: 0.875em;
  color: var(--_muted);
  text-align: center;
  unicode-bidi: plaintext;
}
.rst-content .rst-mermaid-error {
  text-align: start;
  padding: 0.7em 0.9em;
  border: 1px solid color-mix(in srgb, var(--rst-danger, #e03131) 45%, transparent);
  border-inline-start: 4px solid var(--rst-danger, #e03131);
  border-radius: calc(var(--_radius) - 2px);
  background: color-mix(in srgb, var(--rst-danger, #e03131) 8%, transparent);
  color: var(--rst-danger, #e03131);
  font-size: 0.875em;
}
.rst-content .rst-mermaid-error-title {
  display: block;
  font-weight: 700;
  margin-block-end: 0.35em;
}
.rst-content .rst-mermaid-error-detail {
  margin: 0;
  padding: 0.45em 0.6em;
  border: 0;
  background: color-mix(in srgb, var(--_code-bg) 80%, transparent);
  color: var(--_fg);
  font-size: 0.82em;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* components & islands */
.rst-content .rst-component { display: block; }
.rst-content span.rst-component { display: inline; margin-block: 0; }
.rst-content .rst-component-error { outline: 1px dashed var(--rst-danger, #e03131); outline-offset: 2px; }
.rst-content .rst-component-unknown {
  display: block;
  border: 1px dashed var(--_border);
  border-radius: var(--_radius);
  padding: 0.5em 0.8em;
  margin-block: ${blockSpacing("1.35em", "1.1em")};
}
.rst-content span.rst-component-unknown { display: inline; padding: 0.05em 0.3em; margin: 0; }
.rst-content .rst-component-unknown-label {
  display: block; font-family: var(--_mono); font-size: 0.75em; color: var(--_muted); margin-block-end: 0.25em;
}
.rst-content span.rst-component-unknown > .rst-component-unknown-label { display: inline; margin-inline-end: 0.35em; }
.rst-content .rst-expression { color: var(--_muted); background: transparent; border: 1px dashed var(--_border); }
.rst-content .rst-expression-block { margin-block: ${blockSpacing("1.25em", "1em")}; }

/* footnotes */
.rst-content .footnotes { margin-block-start: ${blockSpacing("2.5em")}; padding-block-start: 1em; border-block-start: 1px solid var(--_border); font-size: 0.9em; color: var(--_muted); }
.rst-content .footnotes h2 { font-size: 1em; border: 0; margin-block: 0 0.5em; }
.rst-content .sr-only { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.rst-content details > summary { cursor: pointer; }
.rst-content figure { margin-inline: 0; }
.rst-content figcaption { color: var(--_muted); font-size: 0.9em; text-align: center; }

/* zero outer collapse at container edges */
.rst-content > :first-child { margin-block-start: 0; }
.rst-content > :last-child { margin-block-end: 0; }

/* preview scroller */
.rst-preview { overflow: auto; overscroll-behavior: contain; position: relative; }
.rst-preview:focus-visible { outline: 2px solid var(--rst-focus-ring, var(--rst-accent, #0b7285)); outline-offset: -2px; }
.rst-preview > .rst-content { padding: 1rem 1.25rem 3rem; }
`;

/** Scoped CSS for `.rst-content` (and `.rst-preview`) including KaTeX with CDN fonts. */
/**
 * Renderer stylesheet with KaTeX fonts loaded from `fontBaseUrl`: a URL / relative path to a copy of
 * `katex/dist/fonts` (e.g. a VS Code `asWebviewUri`), or `false` to omit the `@font-face` rules.
 */
export function buildRendererCss(fontBaseUrl?: string | false): string {
  return `@layer raasta {\n${katexCss(fontBaseUrl)}\n${CONTENT_CSS}${DIFF_CSS}}\n`;
}

/** Default stylesheet; KaTeX fonts are the copies bundled with this package (see `katexCss`). */
export const rendererCss = buildRendererCss();
