/** Core WYSIWYG styles (content typography, islands, components). UX chrome CSS comes from `ux/`. */
export const wysiwygCoreCss = /* css */ `
@layer raasta {
.rst-wysiwyg {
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
  padding: 1rem 1.25rem 3rem;
  outline: none;
  font-family: var(--rst-font-sans, Vazirmatn, "Vazir", "Noto Sans Arabic", Tahoma, system-ui, sans-serif);
  font-size: var(--rst-font-size, 1rem);
  line-height: var(--rst-line-height, 1.9);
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
.rst-wysiwyg .ProseMirror p { margin-block: 0.95em 0.85em; }
.rst-wysiwyg .ProseMirror :is(h2, h3, h4, h5, h6) { font-weight: 700; }
.rst-wysiwyg .ProseMirror h1 { margin-block: 2.1em 0.9em; line-height: 1.25; font-size: 1.9em; font-weight: 800; }
.rst-wysiwyg .ProseMirror h2 { margin-block: 1.9em 0.8em; line-height: 1.3; font-size: 1.5em; }
.rst-wysiwyg .ProseMirror h3 { margin-block: 1.65em 0.7em; line-height: 1.35; font-size: 1.25em; }
.rst-wysiwyg .ProseMirror h4 { margin-block: 1.45em 0.6em; line-height: 1.4; font-size: 1.1em; }
.rst-wysiwyg .ProseMirror :is(h5, h6) { margin-block: 1.3em 0.55em; line-height: 1.45; font-size: 1em; }
.rst-wysiwyg .ProseMirror a { color: var(--rst-accent, #2563eb); text-decoration: underline; text-underline-offset: 0.2em; }
.rst-wysiwyg .ProseMirror a[data-unsafe-href] {
  color: var(--rst-fg-muted, #59636e);
  text-decoration-style: dotted;
  cursor: not-allowed;
}
.rst-wysiwyg .ProseMirror code {
  font-family: var(--rst-font-mono, ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace);
  font-size: 0.88em;
  padding: 0.1em 0.35em;
  border-radius: calc(var(--rst-radius, 6px) * 0.6);
  background: var(--rst-code-bg, rgba(127, 127, 127, 0.14));
  unicode-bidi: isolate;
  direction: ltr;
}
.rst-wysiwyg .ProseMirror blockquote {
  margin-block: 1.35em 1.1em;
  margin-inline: 0;
  padding-inline-start: 1.1em;
  border-inline-start: 3px solid var(--rst-border, #d0d7de);
  color: var(--rst-fg-muted, #59636e);
}
.rst-wysiwyg .ProseMirror hr {
  border: 0;
  border-block-start: 2px solid var(--rst-border, #d0d7de);
  margin-block: 2.1em 1.8em;
}
.rst-wysiwyg .ProseMirror hr.ProseMirror-selectednode { border-color: var(--rst-accent, #2563eb); }
.rst-wysiwyg .ProseMirror :is(ul, ol) { margin-block: 1.1em 0.95em; margin-inline: 0; padding-inline-start: 1.6em; }
.rst-wysiwyg .ProseMirror :is(li, .rst-task-content) > :is(ul, ol) { margin-block: 0.45em 0.35em; padding-inline-start: 1.5em; }
.rst-wysiwyg .ProseMirror li { margin-block: 0.4em; }
.rst-wysiwyg .ProseMirror :is(li, .rst-task-content) > p { margin-block: 0.35em; }
.rst-wysiwyg .ProseMirror ul:is([data-task-list="true"], :has(> li.rst-task-item)) { list-style: none; padding-inline-start: 0.25em; }
.rst-wysiwyg .ProseMirror :is(li, .rst-task-content) > ul:is([data-task-list="true"], :has(> li.rst-task-item)) { padding-inline-start: 1.5em; }
.rst-wysiwyg .ProseMirror li.rst-task-item {
  list-style: none;
  display: flex;
  gap: 0.6em;
  align-items: flex-start;
  margin-inline-start: 0;
}
.rst-wysiwyg .ProseMirror > :first-child,
.rst-wysiwyg .ProseMirror :is(blockquote, li, .rst-task-content, .rst-callout-body) > :first-child { margin-block-start: 0; }
.rst-wysiwyg .ProseMirror > :last-child,
.rst-wysiwyg .ProseMirror :is(blockquote, li, .rst-task-content, .rst-callout-body) > :last-child { margin-block-end: 0; }
.rst-wysiwyg .ProseMirror li.rst-task-item > .rst-task-check { flex: none; margin-block-start: 0.28em; display: inline-flex; align-items: center; line-height: 1; user-select: none; }
.rst-wysiwyg .rst-task-check input { margin: 0; inline-size: 1.05em; block-size: 1.05em; vertical-align: -0.15em; accent-color: var(--rst-accent, #2563eb); cursor: pointer; }
.rst-wysiwyg .rst-task-content { flex: 1 1 auto; min-width: 0; }
.rst-wysiwyg .rst-task-item[data-checked="true"] > .rst-task-content { color: var(--rst-fg-muted, #59636e); text-decoration: line-through; }

/* tables */
.rst-wysiwyg .tableWrapper { overflow-x: auto; }
.rst-wysiwyg :is(.rst-island, .tableWrapper, .rst-component, .rst-image) { margin-block: 1.5em 1.15em; }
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
  padding: 0.2em 0.5em;
  font: 0.75rem/1.6 var(--rst-font-sans, system-ui, sans-serif);
  color: var(--rst-fg-muted, #59636e);
  border-block-end: 1px solid var(--rst-border, #d0d7de);
  user-select: none;
}
.rst-island-lang {
  font: inherit; color: inherit; background: transparent;
  border: 1px solid transparent; border-radius: 4px; padding: 0 0.3em; width: 9em;
}
.rst-island-lang:is(:hover, :focus) { border-color: var(--rst-border, #d0d7de); outline: none; }
.rst-island-copy { margin-inline-start: auto; }
.rst-island-header button, .rst-component-header button, .rst-callout-header button {
  font: inherit; color: inherit; background: transparent; cursor: pointer;
  border: 1px solid transparent; border-radius: 4px; padding: 0 0.45em;
}
.rst-island-header button:is(:hover, :focus-visible), .rst-component-header button:is(:hover, :focus-visible), .rst-callout-header button:is(:hover, :focus-visible) {
  border-color: var(--rst-border, #d0d7de); background: var(--rst-surface, transparent); outline: none;
}
.rst-island-badge {
  font-weight: 600; letter-spacing: 0.02em; text-transform: uppercase;
  padding: 0 0.4em; border-radius: 4px; background: var(--rst-surface-2, rgba(127, 127, 127, 0.14));
}
.rst-island-raw .rst-island-badge { color: var(--rst-warning, #b45309); }
.rst-island .cm-editor { background: transparent; font-size: 0.9em; }
.rst-island .cm-editor.cm-focused { outline: none; }
.rst-island .cm-scroller { font-family: var(--rst-font-mono, ui-monospace, Menlo, Consolas, monospace); line-height: 1.6; }
.rst-island .cm-content { padding: 0.6em 0; caret-color: var(--rst-fg, #1f2328); }
.rst-island .cm-cursor, .rst-island .cm-dropCursor {
  /* CodeMirror installs its default cursor border outside the raasta layer. */
  border-left-color: var(--rst-fg, #1f2328) !important;
  border-right-color: var(--rst-fg, #1f2328) !important;
  border-inline-start-color: var(--rst-fg, #1f2328) !important;
}
.rst-island .cm-line { padding-inline: 0.8em; }
.rst-island .cm-placeholder { color: var(--rst-fg-muted, #8c959f); }
.rst-island .cm-matchingBracket { background: var(--rst-selection, rgba(37, 99, 235, 0.2)); }
.rst-island .tok-keyword, .rst-island .tok-modifier, .rst-island .tok-operatorKeyword { color: var(--rst-syntax-keyword, #cf222e); }
.rst-island .tok-string, .rst-island .tok-string2 { color: var(--rst-syntax-string, #0a3069); }
.rst-island .tok-number, .rst-island .tok-bool, .rst-island .tok-atom { color: var(--rst-syntax-number, #0550ae); }
.rst-island .tok-comment { color: var(--rst-syntax-comment, #6e7781); font-style: italic; }
.rst-island .tok-variableName.tok-definition, .rst-island .tok-function { color: var(--rst-syntax-function, #8250df); }
.rst-island .tok-typeName, .rst-island .tok-className, .rst-island .tok-tagName { color: var(--rst-syntax-type, #116329); }
.rst-island .tok-propertyName, .rst-island .tok-attributeName { color: var(--rst-syntax-property, #953800); }
.rst-island .tok-heading { font-weight: 700; }
.rst-island .tok-emphasis { font-style: italic; }
.rst-island .tok-strong { font-weight: 700; }
.rst-island .tok-link, .rst-island .tok-url { text-decoration: underline; }
.rst-island .tok-invalid { color: var(--rst-danger, #cf222e); }
.rst-island-preview {
  padding: 0.75em 1em;
  border-block-start: 1px dashed var(--rst-border, #d0d7de);
  background: var(--rst-bg, transparent);
  overflow-x: auto;
  cursor: text;
}
.rst-island-frontmatter { font-size: 0.92em; }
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
  min-width: 16rem; max-width: min(28rem, 90vw);
  padding: 0.5em;
  font: 0.85rem/1.5 var(--rst-font-sans, system-ui, sans-serif);
  color: var(--rst-fg, #1f2328);
  text-align: start;
  white-space: normal;
  background: var(--rst-surface, #fff);
  border: 1px solid var(--rst-border, #d0d7de);
  border-radius: var(--rst-radius, 6px);
  box-shadow: var(--rst-shadow, 0 8px 24px rgba(0, 0, 0, 0.14));
  cursor: auto;
}
.rst-popover :is(input, textarea, select) {
  font: inherit; color: inherit; background: var(--rst-bg, #fff);
  border: 1px solid var(--rst-border, #d0d7de); border-radius: 4px; padding: 0.25em 0.45em;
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
.rst-component-block.ProseMirror-selectednode { border-color: var(--rst-accent, #2563eb); }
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
.rst-component-preview [data-rst-slot="children"] { outline: 1px dashed var(--rst-border, #d0d7de); outline-offset: 2px; min-height: 1.5em; }
.rst-component-inline {
  display: inline-flex; align-items: baseline; gap: 0.3em;
  padding: 0 0.35em; border-radius: 4px;
  background: var(--rst-surface-2, rgba(127, 127, 127, 0.12));
  border: 1px solid var(--rst-border, #d0d7de);
  cursor: pointer;
}
.rst-component-inline .rst-component-label { font-size: 0.8em; }
.rst-props-popover { min-width: 18rem; }
.rst-props-form { display: flex; flex-direction: column; gap: 0.5em; }
.rst-props-title { font-weight: 700; }
.rst-prop-field { display: flex; flex-direction: column; gap: 0.15em; }
.rst-prop-check { display: flex; align-items: center; gap: 0.4em; }
.rst-prop-check input { width: auto; }
.rst-prop-required { color: var(--rst-danger, #cf222e); margin-inline-start: 0.2em; }
.rst-prop-description { color: var(--rst-fg-muted, #59636e); }
.rst-props-actions { display: flex; gap: 0.4em; flex-wrap: wrap; }
.rst-props-actions .rst-button {
  font: inherit; cursor: pointer; padding: 0.2em 0.8em; border-radius: 4px;
  border: 1px solid var(--rst-border, #d0d7de); background: var(--rst-surface, #fff); color: inherit;
}
.rst-props-actions .rst-button-primary { background: var(--rst-accent, #2563eb); color: var(--rst-accent-fg, #fff); border-color: transparent; }
.rst-props-actions .rst-button-danger { color: var(--rst-danger, #cf222e); margin-inline-start: auto; }

/* callouts */
.rst-callout {
  --rst-callout-color: var(--rst-accent, #2563eb);
  margin-block: 1.4em 1.1em;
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

.rst-wysiwyg[data-readonly="true"] .rst-island-lang,
.rst-wysiwyg[data-readonly="true"] .rst-component-props-button { pointer-events: none; }
}
`;
