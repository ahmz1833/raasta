import { syntaxColor } from "@raasta/core/code";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

const themeSans = "var(--rst-font-sans, system-ui, -apple-system, 'Segoe UI', Vazirmatn, Tahoma, sans-serif)";
const themeMono = "var(--rst-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)";
// The theme's fonts stay behind the chosen one, which may have no Persian letters.
const sans = `var(--rst-content-font, ${themeSans}), ${themeSans}`;
const mono = `var(--rst-content-font-mono, ${themeMono}), ${themeMono}`;
const muted = "var(--rst-fg-muted, #6b7280)";
const accent = "var(--rst-accent, #2563eb)";

export const sourceTheme = EditorView.theme({
  "&": {
    color: "var(--rst-fg, #111827)",
    backgroundColor: "var(--rst-bg, #fff)",
    fontSize: "calc(var(--rst-font-size, 1rem) * var(--rst-zoom, 1))",
    height: "100%",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    direction: "var(--_rst-gutter-dir, inherit)",
    fontFamily: sans,
    lineHeight: "calc(var(--rst-line-height, 1.75) * var(--rst-line-spacing, 1))",
  },
  "&.rst-source-mono .cm-scroller": { fontFamily: mono },
  ".cm-content": {
    padding: "calc(1rem + var(--rst-find-space, 0px)) 0 1rem",
    caretColor: "var(--rst-fg, #111827)",
  },
  ".cm-line": { padding: "0 1rem" },
  ".cm-line.rst-line-code": { fontFamily: mono, fontSize: "0.9em" },
  ".cm-line.rst-line-h1": { fontSize: "1.6em", fontWeight: "700" },
  ".cm-line.rst-line-h2": { fontSize: "1.4em", fontWeight: "700" },
  ".cm-line.rst-line-h3": { fontSize: "1.2em", fontWeight: "650" },
  ".cm-line.rst-line-h4": { fontSize: "1.1em", fontWeight: "650" },
  ".cm-line.rst-line-h5, .cm-line.rst-line-h6": { fontWeight: "650" },
  ".rst-isolate": { unicodeBidi: "isolate" },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--rst-fg, #111827)",
    borderRightColor: "var(--rst-fg, #111827)",
    borderInlineStartColor: "var(--rst-fg, #111827)",
  },
  "&[data-bidi-edge] .cm-cursorLayer:not(.rst-edge-caret) .cm-cursor-primary": { display: "none !important" },
  "&[data-bidi-flag] .cm-cursor-primary::after": {
    content: '""',
    position: "absolute",
    top: "0",
    width: "5px",
    height: "6px",
    backgroundColor: "var(--rst-fg, #111827)",
    pointerEvents: "none",
  },
  // The side says where typed text appears; the head shows which way it grows (the run's direction).
  '&[data-bidi-flag="right"] .cm-cursor-primary::after': { left: "-1px" },
  '&[data-bidi-flag="left"] .cm-cursor-primary::after': { left: "-5px" },
  '&[data-bidi-dir="ltr"] .cm-cursor-primary::after': { clipPath: "polygon(100% 50%, 0 0, 0 100%)" },
  '&[data-bidi-dir="rtl"] .cm-cursor-primary::after': { clipPath: "polygon(0 50%, 100% 0, 100% 100%)" },
  // CodeMirror cuts off mixed-direction selections in wrapped lines; `selectionLayer` draws them instead.
  ".cm-selectionLayer:not(.rst-selection-layer) .cm-selectionBackground": { display: "none" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--rst-selection, rgba(37, 99, 235, 0.22))",
  },
  ".cm-gutters": {
    direction: "inherit",
    // The color may be translucent, but text that scrolls sideways must not show through.
    "--_gutter-bg": "var(--rst-gutter-bg, var(--rst-surface, #f9fafb))",
    background: "linear-gradient(var(--_gutter-bg), var(--_gutter-bg)) var(--rst-bg, #fff)",
    color: muted,
    border: "none",
    borderInlineEnd: "1px solid var(--rst-border, #e5e7eb)",
    fontFamily: mono,
    fontSize: "0.82em",
    userSelect: "none",
  },
  ".cm-lineNumbers": { direction: "ltr" },
  // Painted under the selection layer, which a solid color would hide.
  ".cm-activeLine": { position: "relative", backgroundColor: "transparent" },
  ".cm-activeLine::before": {
    content: '""',
    position: "absolute",
    inset: "0",
    zIndex: "-10",
    pointerEvents: "none",
    backgroundColor: "var(--rst-active-line, color-mix(in srgb, var(--rst-fg, #111827) 5%, transparent))",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--rst-active-line, color-mix(in srgb, var(--rst-fg, #111827) 6.5%, transparent))",
    color: "var(--rst-fg, #111827)",
  },
  ".cm-placeholder": { color: muted },
  ".rst-invisible": { position: "relative" },
  ".rst-invisible::after": {
    position: "absolute",
    insetInlineStart: "0",
    top: "0.1em",
    fontSize: "0.6em",
    lineHeight: "1",
    color: "var(--rst-invisible, #e11d48)",
    pointerEvents: "none",
    fontFamily: mono,
    transform: "translateX(-50%)",
  },
  '.rst-invisible[data-char="zwnj"]::after': { content: '"|"', fontWeight: "700" },
  '.rst-invisible[data-char="zwj"]::after': { content: '"+"' },
  '.rst-invisible[data-char="lrm"]::after': { content: '"›"' },
  '.rst-invisible[data-char="rlm"]::after': { content: '"‹"' },
  '.rst-invisible[data-char="alm"]::after': { content: '"‹"' },
  '.rst-invisible[data-char="nbsp"]': {
    backgroundColor: "color-mix(in srgb, var(--rst-invisible, #e11d48) 18%, transparent)",
  },
  '.rst-invisible[data-char="lre"]::after, .rst-invisible[data-char="rle"]::after, .rst-invisible[data-char="pdf"]::after, .rst-invisible[data-char="lro"]::after, .rst-invisible[data-char="rlo"]::after, .rst-invisible[data-char="lri"]::after, .rst-invisible[data-char="rli"]::after, .rst-invisible[data-char="fsi"]::after, .rst-invisible[data-char="pdi"]::after':
    { content: '"¶"' },
  ".cm-tooltip": {
    backgroundColor: "var(--rst-surface, #fff)",
    color: "var(--rst-fg, #111827)",
    border: "1px solid var(--rst-border, #e5e7eb)",
    borderRadius: "var(--rst-radius, 6px)",
    boxShadow: "var(--rst-shadow, 0 4px 16px rgba(0,0,0,.12))",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: accent,
    color: "var(--rst-accent-fg, #fff)",
  },
  ".cm-diagnostic-error": { borderInlineStartColor: "var(--rst-danger, #dc2626)" },
  ".cm-diagnostic-warning": { borderInlineStartColor: "var(--rst-warning, #d97706)" },
  ".cm-lintRange-error": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--rst-danger, #dc2626)",
    textUnderlineOffset: "3px",
  },
  ".cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--rst-warning, #d97706)",
    textUnderlineOffset: "3px",
  },
  ".cm-panels": {
    backgroundColor: "var(--rst-surface, #f9fafb)",
    color: "var(--rst-fg, #111827)",
  },
  ".cm-panels-bottom": { borderTop: "1px solid var(--rst-border, #e5e7eb)" },
  ".cm-panel.cm-gotoLine": { padding: "8px 12px" },
  ".cm-panel .cm-textfield, .cm-panel .cm-button": {
    height: "28px",
    padding: "0 8px",
    border: "1px solid var(--rst-border, #e5e7eb)",
    borderRadius: "calc(var(--rst-radius, 8px) - 3px)",
    background: "var(--rst-bg, #fff)",
    color: "inherit",
  },
  ".cm-panel .cm-button:hover": { background: "var(--rst-surface-2, #f3f4f6)" },
});

export const sourceHighlight = HighlightStyle.define([
  { tag: t.heading, fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  // Programming ligatures can paint consecutive Markdown markers outside their RTL selection boxes.
  { tag: [t.processingInstruction, t.contentSeparator], color: muted, fontVariantLigatures: "none" },
  { tag: t.quote, color: muted },
  { tag: t.monospace, fontFamily: mono, fontSize: "0.9em", color: "var(--rst-code-fg, inherit)" },
  { tag: [t.link, t.url], color: accent },
  { tag: t.labelName, color: muted },
  { tag: t.meta, color: muted, fontFamily: mono },
  { tag: t.special(t.string), fontFamily: mono, color: "var(--rst-math-fg, #7c3aed)" },
  { tag: [t.tagName, t.angleBracket], color: `var(--rst-tag-fg, ${syntaxColor("type")})` },
  { tag: t.attributeName, color: `var(--rst-attr-fg, ${syntaxColor("property")})` },
  { tag: [t.attributeValue, t.string], color: `var(--rst-string-fg, ${syntaxColor("string")})` },
  { tag: t.special(t.brace), color: "var(--rst-expr-fg, #a21caf)", fontFamily: mono },
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: `var(--rst-keyword-fg, ${syntaxColor("keyword")})` },
  { tag: [t.number, t.bool, t.null, t.atom], color: `var(--rst-number-fg, ${syntaxColor("number")})` },
  { tag: [t.comment, t.lineComment, t.blockComment], color: syntaxColor("comment"), fontStyle: "italic" },
  {
    tag: [
      t.function(t.variableName),
      t.function(t.propertyName),
      t.definition(t.variableName),
      t.standard(t.variableName),
    ],
    color: `var(--rst-fn-fg, ${syntaxColor("function")})`,
  },
  { tag: t.typeName, color: `var(--rst-tag-fg, ${syntaxColor("type")})` },
  { tag: t.inserted, color: syntaxColor("type") },
  { tag: [t.deleted, t.invalid], color: "var(--rst-danger, #dc2626)" },
]);

export function themeExtension(): Extension {
  return [sourceTheme, syntaxHighlighting(sourceHighlight)];
}

/** Wrapper chrome; CodeMirror's own theme is injected by the view at runtime. */
export const sourceCss = `@layer raasta {
  .rst-source[data-line-number-position="auto"][data-document-dir="rtl"] { --_rst-gutter-dir: var(--rst-line-number-direction, rtl); }
  .rst-source[data-line-number-position="auto"][data-document-dir="ltr"] { --_rst-gutter-dir: var(--rst-line-number-direction, ltr); }
  .rst-source[data-line-number-position="left"] { --_rst-gutter-dir: ltr; }
  .rst-source[data-line-number-position="right"] { --_rst-gutter-dir: rtl; }
  .rst-source {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    background: var(--rst-bg, #fff);
    color: var(--rst-fg, #111827);
  }
  .rst-source > .cm-editor {
    flex: 1 1 auto;
    min-height: inherit;
  }
  .rst-source .cm-editor.cm-focused {
    outline: none;
  }
  .rst-source .cm-editor.rst-source-mono .cm-scroller,
  .rst-source .cm-editor.rst-source-mono .cm-line {
    font-family: ${mono};
  }
  .rst-source .cm-editor.rst-source-mono .cm-content {
    font-size: 0.94em;
  }
  /* In a layer, !important also beats the unlayered !important rules of browser extensions that force a direction. */
  .rst-source .cm-content { direction: inherit !important; }
  .rst-source .cm-line { text-align: start !important; unicode-bidi: isolate !important; }
  .rst-source .cm-line[data-rst-dir="rtl"] { direction: rtl !important; }
  .rst-source :is(.cm-line[data-rst-dir="ltr"], .rst-isolate[dir="ltr"]) { direction: ltr !important; }
  .rst-source .rst-isolate[dir="rtl"] { direction: rtl !important; }
  .rst-source[data-readonly="true"] .cm-cursor {
    display: none;
  }
}
`;
