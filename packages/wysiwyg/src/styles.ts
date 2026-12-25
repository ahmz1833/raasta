import { codeTokenCss } from "@raasta/core/code";
import { blockSpacing, codeCopyCss, listMarkerCss } from "@raasta/renderer";

/** Core WYSIWYG styles (content typography, islands, components). UX chrome CSS comes from `ux/`. */
export const wysiwygCoreCss = /* css */ `
@layer raasta {
.rst-wysiwyg {
  --_sans: var(--rst-font-sans, Vazirmatn, "Vazir", "Noto Sans Arabic", Tahoma, system-ui, sans-serif);
  --_code: var(--rst-font-mono, ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace);
  --_mono: var(--rst-content-font-mono, var(--_code)), var(--_code);
  position: relative;
  color: var(--rst-fg, #1f2328);
  background: var(--rst-bg, transparent);
}
.rst-wysiwyg .ProseMirror {
  position: relative;
  box-sizing: border-box;
  max-width: var(--rst-content-max-width, 48rem);
  min-height: 100%;
  margin-inline: auto;
  padding: calc(1rem + var(--rst-find-space, 0px)) 1.25rem 3rem;
  outline: none;
  font-family: var(--rst-content-font, var(--_sans)), var(--_sans);
  font-size: calc(var(--rst-font-size, 1rem) * var(--rst-zoom, 1));
  line-height: calc(var(--rst-line-height, 1.9) * var(--rst-line-spacing, 1));
  word-wrap: break-word;
  white-space: pre-wrap;
  white-space: break-spaces;
  font-variant-ligatures: none;
  font-feature-settings: "liga" 0;
  caret-color: var(--rst-accent, #2563eb);
  tab-size: 4;
}
.rst-wysiwyg .ProseMirror ::selection { background: var(--rst-selection, rgba(37, 99, 235, 0.22)); }
.rst-wysiwyg .ProseMirror :is(p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote):not([dir]) {
  unicode-bidi: plaintext;
  text-align: start;
}
/* In a layer, !important also beats the unlayered !important rules of browser extensions that force a direction. */
.rst-wysiwyg :is(.ProseMirror, .ProseMirror *)[data-rst-dir] { unicode-bidi: isolate !important; }
.rst-wysiwyg :is(.ProseMirror, .ProseMirror *)[data-rst-dir="rtl"] { direction: rtl !important; }
.rst-wysiwyg :is(.ProseMirror, .ProseMirror *)[data-rst-dir="ltr"],
.rst-wysiwyg .ProseMirror :is(code, .rst-ltr-isolate, .rst-math-inline),
.rst-wysiwyg .rst-island,
.rst-wysiwyg .rst-island :is(.cm-editor, .cm-scroller, .cm-content, .cm-line, .rst-mermaid-preview) { direction: ltr !important; }
.rst-wysiwyg .rst-island .cm-line { text-align: left !important; }
.rst-wysiwyg :is(.rst-island-header, .rst-island-editor, .rst-callout-header, .rst-callout-body, .rst-component-body, .rst-component-children, .rst-task-content) { direction: inherit !important; }
/* The "Auto RTL/LTR Switcher" extension marks the editor with data-auto-dir and aligns every block to one side. */
.rst-wysiwyg .ProseMirror[data-auto-dir] [data-rst-dir]:not([data-align]) { text-align: start !important; }
.rst-wysiwyg .ProseMirror p { margin-block: ${blockSpacing("0.95em", "0.85em")}; }
.rst-wysiwyg[data-rst-justify] .ProseMirror p:not(:where(table *)) { text-align: justify; text-align-last: start; }
.rst-wysiwyg .ProseMirror :is(h2, h3, h4, h5, h6) { font-weight: 700; }
.rst-wysiwyg .ProseMirror h1 { margin-block: ${blockSpacing("2.1em", "0.9em")}; line-height: 1.25; font-size: 1.9em; font-weight: 800; }
.rst-wysiwyg .ProseMirror h2 { margin-block: ${blockSpacing("1.9em", "0.8em")}; line-height: 1.3; font-size: 1.5em; }
.rst-wysiwyg .ProseMirror h3 { margin-block: ${blockSpacing("1.65em", "0.7em")}; line-height: 1.35; font-size: 1.25em; }
.rst-wysiwyg .ProseMirror h4 { margin-block: ${blockSpacing("1.45em", "0.6em")}; line-height: 1.4; font-size: 1.1em; }
.rst-wysiwyg .ProseMirror :is(h5, h6) { margin-block: ${blockSpacing("1.3em", "0.55em")}; line-height: 1.45; font-size: 1em; }
.rst-wysiwyg .ProseMirror a { color: var(--rst-accent, #2563eb); text-decoration: underline; text-underline-offset: 0.2em; }
.rst-wysiwyg .ProseMirror a[data-unsafe-href] {
  color: var(--rst-fg-muted, #59636e);
  text-decoration-style: dotted;
  cursor: not-allowed;
}
.rst-wysiwyg .ProseMirror code {
  font-family: var(--_mono);
  font-size: 0.88em;
  padding: 0.1em 0.35em;
  border-radius: calc(var(--rst-radius, 6px) * 0.6);
  background: var(--rst-code-bg, rgba(127, 127, 127, 0.14));
  unicode-bidi: isolate;
  direction: ltr;
  white-space: break-spaces;
  overflow-wrap: anywhere;
}
.rst-wysiwyg .ProseMirror blockquote {
  margin-block: ${blockSpacing("1.35em", "1.1em")};
  margin-inline: 0;
  padding-inline-start: 1.1em;
  border-inline-start: 3px solid var(--rst-border, #d0d7de);
  color: var(--rst-fg-muted, #59636e);
}
.rst-wysiwyg .ProseMirror hr {
  border: 0;
  border-block-start: 2px solid var(--rst-border, #d0d7de);
  margin-block: ${blockSpacing("2.1em", "1.8em")};
}
.rst-wysiwyg .ProseMirror hr.ProseMirror-selectednode { border-color: var(--rst-accent, #2563eb); }
.rst-wysiwyg .ProseMirror :is(ul, ol) { margin-block: ${blockSpacing("1.1em", "0.95em")}; margin-inline: 0; padding-inline: 0; }
.rst-wysiwyg .ProseMirror :is(li, .rst-task-content) > :is(ul, ol) { margin-block: ${blockSpacing("0.45em", "0.35em")}; }
${listMarkerCss(".rst-wysiwyg .ProseMirror")}
.rst-wysiwyg .ProseMirror li { margin-block: ${blockSpacing("0.4em")}; }
.rst-wysiwyg .ProseMirror :is(li, .rst-task-content) > p { margin-block: ${blockSpacing("0.35em")}; }
.rst-wysiwyg .ProseMirror li.rst-task-item { position: relative; list-style: none; }
.rst-wysiwyg .ProseMirror > :first-child,
.rst-wysiwyg .ProseMirror :is(blockquote, li, .rst-task-content, .rst-callout-body) > :first-child { margin-block-start: 0; }
.rst-wysiwyg .ProseMirror > :last-child,
.rst-wysiwyg .ProseMirror :is(blockquote, li, .rst-task-content, .rst-callout-body) > :last-child { margin-block-end: 0; }
.rst-wysiwyg .ProseMirror li.rst-task-item > .rst-task-check { position: absolute; inset-inline-end: calc(100% + 0.45em); inset-block-start: 0; height: 1lh; display: inline-flex; align-items: center; user-select: none; }
.rst-wysiwyg .rst-task-check input { margin: 0; inline-size: 1.05em; block-size: 1.05em; vertical-align: -0.15em; accent-color: var(--rst-accent, #2563eb); cursor: pointer; }
.rst-wysiwyg .rst-task-item[data-checked="true"] > .rst-task-content > p { color: var(--rst-fg-muted, #59636e); text-decoration: line-through; }

/* tables */
.rst-wysiwyg .tableWrapper { overflow-x: auto; }
.rst-wysiwyg :is(.rst-island, .tableWrapper, .rst-component, .rst-image) { margin-block: ${blockSpacing("1.5em", "1.15em")}; }
.rst-wysiwyg .ProseMirror table { border-collapse: collapse; table-layout: fixed; width: 100%; overflow: hidden; }
.rst-wysiwyg .ProseMirror :is(td, th) {
  position: relative;
  min-width: 4em;
  padding: 0.35em 0.6em;
  border: 1px solid var(--rst-border, #d0d7de);
  vertical-align: top;
  box-sizing: border-box;
}
.rst-wysiwyg .ProseMirror th { background: var(--rst-surface-2, rgba(127, 127, 127, 0.08)); font-weight: 700; }
.rst-wysiwyg .ProseMirror :is(td, th)[data-align="left"] { text-align: left; }
.rst-wysiwyg .ProseMirror :is(td, th)[data-align="center"] { text-align: center; }
.rst-wysiwyg .ProseMirror :is(td, th)[data-align="right"] { text-align: right; }
.rst-wysiwyg .ProseMirror .selectedCell::after {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: var(--rst-selection, rgba(37, 99, 235, 0.18));
}
.rst-wysiwyg .ProseMirror .column-resize-handle {
  position: absolute; inset-inline-end: -2px; inset-block: 0; width: 4px;
  background: var(--rst-accent, #2563eb); pointer-events: none;
}
.rst-wysiwyg .ProseMirror.resize-cursor { cursor: col-resize; }

/* placeholder */
.rst-wysiwyg .ProseMirror .rst-placeholder::before {
  content: attr(data-placeholder);
  float: inline-start;
  height: 0;
  pointer-events: none;
  color: var(--rst-fg-muted, #8c959f);
  opacity: 0.75;
}
.rst-wysiwyg .ProseMirror .rst-empty-hint::before { opacity: 0.5; }

/* cursors */
.rst-wysiwyg .ProseMirror-gapcursor { display: none; pointer-events: none; position: absolute; }
.rst-wysiwyg .ProseMirror-gapcursor::after {
  content: ""; display: block; position: absolute; top: -2px; width: 20px;
  border-top: 1px solid var(--rst-fg, #1f2328);
  animation: rst-cursor-blink 1.1s steps(2, start) infinite;
}
.rst-wysiwyg .ProseMirror-focused .ProseMirror-gapcursor { display: block; }
@keyframes rst-cursor-blink { to { visibility: hidden; } }
.rst-dropcursor { background: var(--rst-accent, #2563eb); }
.rst-wysiwyg .ProseMirror .ProseMirror-selectednode { outline: 2px solid var(--rst-focus-ring, var(--rst-accent, #2563eb)); outline-offset: 2px; }

/* invisibles (hook classes shared with the source engine) */
.rst-wysiwyg .rst-invisible { position: relative; }
.rst-wysiwyg[data-invisibles="true"] .rst-invisible { background: var(--rst-invisible, rgba(234, 88, 12, 0.25)); border-radius: 2px; }
.rst-wysiwyg[data-invisibles="true"] .rst-invisible[data-char="zwnj"] { box-shadow: inset 0 -2px 0 var(--rst-warning, #ea580c); }

/* islands */
.rst-island {
  border: 1px solid var(--rst-border, #d0d7de);
  border-radius: var(--rst-radius, 6px);
  background: var(--rst-code-bg, rgba(127, 127, 127, 0.08));
  direction: ltr;
  text-align: left;
  unicode-bidi: isolate;
  overflow: hidden;
}
.rst-island.ProseMirror-selectednode, .rst-island:focus-within { border-color: var(--rst-accent, #2563eb); outline: none; }
.rst-island-header {
  display: flex; align-items: center; gap: 0.5em;
  padding: 0.25rem 0.625rem 0.25rem 0.75rem; min-height: 1.875rem; box-sizing: content-box;
  font: 0.8125rem/1.6 var(--rst-font-sans, system-ui, sans-serif);
  color: var(--rst-fg-muted, #59636e);
  border-block-end: 1px solid var(--rst-border, #d0d7de);
  user-select: none;
}
.rst-island-lang {
  font: inherit; color: inherit; background: transparent;
  border: 1px solid transparent; border-radius: 4px; padding: 0 0.25rem; width: 9em; min-width: 0;
}
.rst-island-lang:is(:hover, :focus) { border-color: var(--rst-border, #d0d7de); outline: none; }
.rst-island-header[hidden], .rst-island-editor[hidden], .rst-island-preview[hidden] { display: none; }
${codeCopyCss(".rst-island")}
.rst-component-header button, .rst-callout-header button {
  font: inherit; color: inherit; background: transparent; cursor: pointer;
  border: 1px solid transparent; border-radius: 4px; padding: 0 0.45em;
}
.rst-component-header button:is(:hover, :focus-visible), .rst-callout-header button:is(:hover, :focus-visible) {
  border-color: var(--rst-border, #d0d7de); background: var(--rst-surface, transparent); outline: none;
}
.rst-island-badge {
  font-weight: 600; letter-spacing: 0.02em; text-transform: uppercase;
  padding: 0.1rem 0.4rem; border-radius: 4px; background: var(--rst-surface-2, rgba(127, 127, 127, 0.14));
}
.rst-island-raw .rst-island-badge { color: var(--rst-warning, #b45309); }
.rst-island .cm-editor { background: transparent; font-size: 0.9em; }
.rst-island .cm-placeholder { color: var(--rst-fg-muted, #8c959f); }
.rst-island .cm-matchingBracket { background: var(--rst-selection, rgba(37, 99, 235, 0.2)); }
${codeTokenCss(".rst-island")}
.rst-island-preview {
  padding: 0.875rem 1rem;
  border-block-start: 1px dashed var(--rst-border, #d0d7de);
  background: var(--rst-bg, transparent);
  overflow-x: auto;
  white-space: normal;
}
.rst-island-preview[role="button"] { cursor: pointer; }
.rst-island-preview[role="button"]:focus-visible { outline: 2px solid var(--rst-accent, currentColor); outline-offset: -2px; }
.rst-island[data-collapsed] > .rst-island-preview { border-block-start: 0; }
.rst-island-preview .katex-display { margin: 0.35em 0; }
.rst-island-preview:empty { min-height: 1.5em; }
.rst-raw-preview > pre { margin: 0.5rem 0 0; font: 0.9em/1.6 var(--_mono); white-space: pre-wrap; }
.rst-raw-preview .rst-island-badge { font-size: 0.75rem; }
.rst-html-content { text-align: start; }
.rst-html-content > :first-child { margin-block-start: 0; }
.rst-html-content > :last-child { margin-block-end: 0; }
.rst-mermaid-preview { text-align: center; white-space: normal; }
.rst-mermaid-preview svg { display: block; margin-inline: auto; max-width: 100%; height: auto; }
.rst-mermaid-preview .rst-mermaid-loading { color: var(--rst-fg-muted, #59636e); }
.rst-mermaid-preview .rst-mermaid-error { color: var(--rst-danger, #cf222e); text-align: start; }
.rst-mermaid-preview .rst-mermaid-error-detail { margin-block: 0.3em 0; white-space: pre-wrap; }
.rst-math-error { color: var(--rst-danger, #cf222e); font-family: var(--rst-font-mono, ui-monospace, monospace); }

/* inline atoms */
.rst-math-inline, .rst-raw-inline, .rst-component-inline, .rst-image { position: relative; unicode-bidi: isolate; }
.rst-math-inline { direction: ltr; cursor: pointer; padding-inline: 0.1em; border-radius: 3px; }
.rst-math-inline.rst-math-empty { color: var(--rst-fg-muted, #8c959f); }
.rst-math-inline:hover { background: var(--rst-surface-2, rgba(127, 127, 127, 0.12)); }
.rst-raw-inline > .rst-atom-content > code {
  white-space: pre-wrap;
  color: var(--rst-warning, #b45309);
  border: 1px dashed var(--rst-border, #d0d7de);
  cursor: pointer;
}
.rst-popover {
  position: absolute;
  inset-block-start: calc(100% + 4px);
  inset-inline-start: 0;
  z-index: 30;
  display: flex; flex-direction: column; gap: 0.4em;
  min-width: min(16rem, calc(100cqi - 2rem)); max-width: min(28rem, calc(100cqi - 2rem));
  max-height: min(26rem, 70vh);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0.9rem;
  font: 0.85rem/1.5 var(--rst-font-sans, system-ui, sans-serif);
  color: var(--rst-fg, #1f2328);
  text-align: start;
  white-space: normal;
  background: var(--rst-bg, #fff);
  border: 1px solid var(--rst-border, #d0d7de);
  border-radius: calc(var(--rst-radius, 6px) + 5px);
  box-shadow: var(--rst-shadow, 0 8px 24px rgba(0, 0, 0, 0.14));
  cursor: auto;
}
.rst-popover :is(input, textarea, select) {
  font: inherit; color: inherit; background: var(--rst-surface, #fff);
  border: 1px solid var(--rst-border, #d0d7de); border-radius: var(--rst-radius, 6px); padding: 0.45em 0.65em;
  box-sizing: border-box; width: 100%;
}
.rst-popover :is(input, textarea, select):focus { outline: 2px solid var(--rst-focus-ring, var(--rst-accent, #2563eb)); outline-offset: -1px; }
.rst-popover [aria-invalid] { border-color: var(--rst-danger, #cf222e); }
.rst-popover :is(textarea[dir="ltr"], input[dir="ltr"]), .rst-math-inline-input, .rst-raw-inline-input, .rst-prop-json {
  font-family: var(--rst-font-mono, ui-monospace, Menlo, Consolas, monospace);
}
.rst-popover-field { display: flex; flex-direction: column; gap: 0.15em; }
.rst-popover-field > span, .rst-popover-label { color: var(--rst-fg-muted, #59636e); font-size: 0.9em; }

/* images */
.rst-image { display: inline-block; max-width: 100%; vertical-align: bottom; }
.rst-image img { display: block; max-width: 100%; height: auto; border-radius: calc(var(--rst-radius, 6px) * 0.7); }
.rst-image[data-state="error"] .rst-atom-content::before {
  content: "⚠"; display: inline-block; padding: 0.5em 0.8em;
  border: 1px dashed var(--rst-border, #d0d7de); border-radius: var(--rst-radius, 6px);
  color: var(--rst-fg-muted, #8c959f);
}
.rst-image[data-state="error"] img { display: none; }
.rst-upload { min-width: 8rem; min-height: 2.5rem; padding: 0.3em; border: 1px dashed var(--rst-border, #d0d7de); border-radius: var(--rst-radius, 6px); }
.rst-upload img { opacity: 0.55; max-height: 12rem; }
.rst-upload-progress {
  display: block; height: 3px; margin-block: 0.3em; border-radius: 2px;
  background: linear-gradient(to right, var(--rst-accent, #2563eb) var(--rst-progress, 0%), var(--rst-surface-2, rgba(127, 127, 127, 0.2)) 0);
}
.rst-upload-label { font-size: 0.75em; color: var(--rst-fg-muted, #59636e); }

/* components */
.rst-component-block {
  position: relative;
  border: 1px solid var(--rst-border, #d0d7de);
  border-radius: var(--rst-radius, 6px);
  background: var(--rst-surface, transparent);
}
.rst-component-block:is(.ProseMirror-selectednode, :focus-within) { border-color: var(--rst-accent, #2563eb); }
.rst-component-block:has(> .rst-component-preview:not(:empty), > .rst-component-body:not([hidden])) > .rst-component-header {
  display: none;
}
.rst-wysiwyg[data-readonly="false"] .rst-component-block > .rst-component-header:has(.rst-props-popover),
.rst-wysiwyg[data-readonly="false"] .rst-component-block:focus-within > .rst-component-header,
.rst-wysiwyg[data-readonly="false"] .ProseMirror-focused .rst-component-block:is(.ProseMirror-selectednode, .rst-component-active) > .rst-component-header {
  display: flex;
}
.rst-component-header {
  position: relative;
  display: flex; align-items: center; gap: 0.5em;
  padding: 0.2em 0.6em;
  font: 0.75rem/1.6 var(--rst-font-sans, system-ui, sans-serif);
  color: var(--rst-fg-muted, #59636e);
  border-block-end: 1px solid var(--rst-border, #d0d7de);
  user-select: none;
}
.rst-component-label { font-weight: 600; color: var(--rst-fg, #1f2328); }
.rst-component-name { font-family: var(--rst-font-mono, ui-monospace, monospace); opacity: 0.8; unicode-bidi: isolate; }
.rst-component-props-button { margin-inline-start: auto; }
.rst-component-block[data-has-spec="false"] .rst-component-label { color: var(--rst-warning, #b45309); }
.rst-component-preview { padding: 0.6em 0.8em; }
.rst-component-preview[hidden], .rst-component-body[hidden] { display: none; }
.rst-component-body { padding: 0.6em 0.8em; }
.rst-component-preview + .rst-component-body { border-block-start: 1px dashed var(--rst-border, #d0d7de); }
.rst-component-preview [data-rst-slot="children"] { min-height: 1.5em; }
.rst-wysiwyg[data-readonly="false"] .ProseMirror-focused .rst-component-active > .rst-component-preview [data-rst-slot="children"] {
  outline: 1px dashed var(--rst-border, #d0d7de); outline-offset: 2px;
}
.rst-component-inline {
  display: inline-flex; align-items: baseline; gap: 0.3em;
  padding: 0 0.35em; border-radius: 4px;
  background: var(--rst-surface-2, rgba(127, 127, 127, 0.12));
  border: 1px solid var(--rst-border, #d0d7de);
  cursor: pointer;
}
.rst-component-inline .rst-component-label { font-size: 0.8em; }
.rst-props-popover { width: 21rem; overflow-wrap: anywhere; }
.rst-props-form { display: flex; flex-direction: column; gap: 0.85em; }
.rst-props-title { font-weight: 650; font-size: 1rem; }
.rst-prop-field { display: flex; flex-direction: column; gap: 0.15em; }
.rst-prop-check { display: flex; align-items: center; gap: 0.4em; }
.rst-prop-check input { width: auto; }
.rst-prop-required { color: var(--rst-danger, #cf222e); margin-inline-start: 0.2em; }
.rst-prop-description { color: var(--rst-fg-muted, #59636e); }
.rst-props-actions { display: flex; gap: 0.5em; flex-wrap: wrap; border-top: 1px solid var(--rst-border, #d0d7de); padding-top: 0.85em; }
.rst-props-actions .rst-button {
  font: inherit; cursor: pointer; padding: 0.45em 0.8em; border-radius: var(--rst-radius, 6px);
  border: 1px solid var(--rst-border, #d0d7de); background: var(--rst-surface, #fff); color: inherit;
}
.rst-props-actions .rst-button-primary { background: var(--rst-accent, #2563eb); color: var(--rst-accent-fg, #fff); border-color: transparent; }
.rst-props-actions .rst-button-danger { color: var(--rst-danger, #cf222e); margin-inline-start: auto; }

/* callouts */
.rst-callout {
  --rst-callout-color: var(--rst-accent, #2563eb);
  margin-block: ${blockSpacing("1.4em", "1.1em")};
  padding: 0.5em 0.9em 0.7em;
  border-inline-start: 4px solid var(--rst-callout-color);
  border-radius: var(--rst-radius, 6px);
  background: color-mix(in srgb, var(--rst-callout-color) 8%, transparent);
}
.rst-callout[data-callout="tip"] { --rst-callout-color: var(--rst-success, #1a7f37); }
.rst-callout[data-callout="warning"] { --rst-callout-color: var(--rst-warning, #b45309); }
.rst-callout[data-callout="danger"] { --rst-callout-color: var(--rst-danger, #cf222e); }
.rst-callout[data-callout="info"] { --rst-callout-color: #0969da; }
.rst-callout-header { display: flex; align-items: center; gap: 0.5em; margin-block-end: 0.3em; user-select: none; }
.rst-callout-kind {
  font: inherit; font-size: 0.8em; font-weight: 700; color: var(--rst-callout-color);
  background: transparent; border: 1px solid transparent; border-radius: 4px; cursor: pointer;
}
.rst-callout-kind:is(:hover, :focus) { border-color: var(--rst-border, #d0d7de); outline: none; }
.rst-callout-title {
  flex: 1; min-width: 0; font: inherit; font-weight: 600; color: inherit;
  background: transparent; border: 0; border-block-end: 1px dashed transparent; padding: 0;
}
.rst-callout-title:is(:hover, :focus) { border-block-end-color: var(--rst-border, #d0d7de); outline: none; }
.rst-callout-title::placeholder { color: var(--rst-fg-muted, #8c959f); font-weight: 400; }
.rst-callout-fold[aria-pressed="false"] { opacity: 0.4; }

.rst-wysiwyg[data-readonly="true"] .rst-island-lang { pointer-events: none; }
.rst-wysiwyg[data-readonly="true"] .rst-component-props-button { display: none; }
}
`;
