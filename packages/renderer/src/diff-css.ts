export const DIFF_CSS = /* css */ `
/* diff */
.rst-diff {
  --_add: var(--rst-diff-added, var(--rst-success, #2b8a3e));
  --_del: var(--rst-diff-removed, var(--rst-danger, #c92a2a));
  --_mod: var(--rst-diff-format, var(--rst-warning, #b35c00));
  overflow: auto; overscroll-behavior: contain; position: relative;
}
.rst-diff > .rst-content { padding: 1rem 1.75rem 3rem; }
.rst-diff[data-layout="split"] > .rst-content { max-width: none; }
.rst-diff-row { position: relative; }
.rst-diff-row:not([data-status="same"])::before {
  content: ""; position: absolute; inset-block: 0; inset-inline-start: -1rem; inline-size: 3px; border-radius: 2px; background: var(--_muted);
}
.rst-diff-row[data-status="added"]::before { background: var(--_add); }
.rst-diff-row[data-status="removed"]::before { background: var(--_del); }
.rst-diff-row[data-current]::before { inline-size: 6px; background: var(--_accent); }
.rst-diff[data-layout="split"] .rst-diff-row, .rst-diff-heads { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 2.5rem; }
.rst-diff-cell { min-width: 0; }
.rst-diff-cell > :first-child { margin-block-start: 0; }
.rst-diff-heads { color: var(--_muted); font-size: 0.85em; margin-block-end: 1rem; border-block-end: 1px solid var(--_border); }
.rst-diff-fold {
  display: block; inline-size: 100%; margin-block: 1em; padding: 0.3em; border: 1px dashed var(--_border); border-radius: var(--_radius);
  background: none; color: var(--_muted); font: inherit; font-size: 0.85em; cursor: pointer;
}
.rst-diff-fold:hover { color: var(--_fg); background: var(--_surface); }
.rst-diff-empty { color: var(--_muted); text-align: center; }

.rst-diff :is(ins, del)[data-rst-diff] { color: inherit; border-radius: 3px; padding-block: 0.1em; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.rst-diff ins[data-rst-diff] { background: color-mix(in srgb, var(--_add) 24%, transparent); text-decoration: none; }
.rst-diff del[data-rst-diff] { background: color-mix(in srgb, var(--_del) 20%, transparent); text-decoration: line-through; text-decoration-color: var(--_del); text-decoration-thickness: 0.09em; unicode-bidi: isolate; }
.rst-diff del[data-rst-diff]:has(+ ins) { margin-inline: 0.1em; }
.rst-diff [data-rst-diff="format"] > input { outline: 2px solid var(--_mod); outline-offset: 2px; }
.rst-diff span[data-rst-diff="format"] { background: color-mix(in srgb, var(--_mod) 16%, transparent); border-block-end: 2px dotted var(--_mod); border-radius: 3px; }
.rst-diff :not(span, ins, del)[data-rst-diff="added"] { background: color-mix(in srgb, var(--_add) 14%, transparent); box-shadow: 0 0 0 0.3em color-mix(in srgb, var(--_add) 14%, transparent); border-radius: 2px; }
.rst-diff :not(span, ins, del)[data-rst-diff="removed"] { background: color-mix(in srgb, var(--_del) 12%, transparent); box-shadow: 0 0 0 0.3em color-mix(in srgb, var(--_del) 12%, transparent); border-radius: 2px; }
.rst-diff :is(li, tr, td, th)[data-rst-diff] { box-shadow: none; }
.rst-diff :is(p, h1, h2, h3, h4, h5, h6, li, td, th, tr, blockquote, ul, ol)[data-rst-diff="removed"] { text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--_del) 70%, transparent); }
.rst-diff [data-rst-diff-line] { display: block; margin-inline: -1rem; padding-inline: 1rem; }
.rst-diff [data-rst-diff-line="added"] { background: color-mix(in srgb, var(--_add) 20%, transparent); }
.rst-diff [data-rst-diff-line="removed"] { background: color-mix(in srgb, var(--_del) 18%, transparent); }
.rst-diff [data-rst-diff-label] {
  display: inline-block; font-weight: 400; margin-inline-start: 0.35em; padding-inline: 0.45em; border-radius: 999px; font-size: 0.75rem; line-height: 1.6;
  color: var(--_mod); background: color-mix(in srgb, var(--_mod) 14%, transparent); vertical-align: 0.15em; user-select: none;
}
@media (forced-colors: active) {
  .rst-diff ins[data-rst-diff] { text-decoration: underline double; }
  .rst-diff [data-rst-diff-line="added"], .rst-diff [data-rst-diff="added"] { border-inline-start: 4px double; }
  .rst-diff [data-rst-diff-line="removed"], .rst-diff [data-rst-diff="removed"] { border-inline-start: 4px dotted; }
}
`;
