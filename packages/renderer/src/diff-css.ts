export const DIFF_CSS = /* css */ `
/* diff */
.rst-diff {
  --_add: var(--rst-diff-added, var(--rst-success, #2b8a3e));
  --_del: var(--rst-diff-removed, var(--rst-danger, #c92a2a));
  --_chg: var(--rst-diff-changed, var(--rst-accent, #0b7285));
  --_mod: var(--rst-diff-format, var(--rst-warning, #8f4700));
  --_add-bg: color-mix(in srgb, var(--_add) 20%, transparent);
  --_del-bg: color-mix(in srgb, var(--_del) 18%, transparent);
  --_add-inline: color-mix(in srgb, var(--_add) 32%, transparent);
  --_del-inline: color-mix(in srgb, var(--_del) 26%, transparent);
  --_chg-bg: color-mix(in srgb, var(--_chg) 10%, transparent);
  --_current-bg: color-mix(in srgb, var(--_chg) 13%, transparent);
  --_ov-add: var(--rst-diff-overview-added, var(--_add));
  --_ov-del: var(--rst-diff-overview-removed, var(--_del));
  --_ov-chg: var(--rst-diff-overview-changed, var(--_chg));
  overflow: auto; overscroll-behavior: contain; position: relative;
}
.rst-diff[data-theme="dark"] {
  --_add-bg: color-mix(in srgb, var(--_add) 28%, transparent);
  --_del-bg: color-mix(in srgb, var(--_del) 26%, transparent);
  --_add-inline: color-mix(in srgb, var(--_add) 42%, transparent);
  --_del-inline: color-mix(in srgb, var(--_del) 38%, transparent);
  --_chg-bg: color-mix(in srgb, var(--_chg) 16%, transparent);
  --_current-bg: color-mix(in srgb, var(--_chg) 18%, transparent);
}
.rst-diff > .rst-content { padding: 1rem 1.75rem 3rem; }
.rst-diff[data-layout="split"] > .rst-content { max-width: none; }
.rst-diff-row { position: relative; }
.rst-diff-row:not([data-status="same"])::before {
  content: ""; position: absolute; inset-block: 0; inset-inline-start: -1rem; inline-size: 3px; border-radius: 2px; background: var(--_chg); opacity: 0.85;
}
.rst-diff-row[data-status="added"]::before { background: var(--_add); opacity: 1; }
.rst-diff-row[data-status="removed"]::before { background: var(--_del); opacity: 1; }
.rst-diff-row[data-current]::before { inline-size: 6px; opacity: 1; }
.rst-diff-row[data-current] { background: linear-gradient(var(--_current-bg) 0 0) center / calc(100% + 1.5rem) calc(100% + 0.6rem) no-repeat; background-clip: border-box; }
.rst-diff .rst-content tr[data-current] { outline: 2px solid var(--_chg); outline-offset: -2px; }
.rst-diff .rst-content tr[data-current]:not([data-rst-diff]) { background: var(--_current-bg); }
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

.rst-diff-overview { position: sticky; inset-block-start: var(--_overview-top, 0px); z-index: 1; height: 0; overflow: visible; pointer-events: none; }
.rst-diff-overview[hidden] { display: none; }
.rst-diff-overview-track { position: absolute; inset-block-start: 0; inset-inline-end: 2px; inline-size: 8px; block-size: var(--_overview-height, 0px); pointer-events: auto; }
.rst-diff-marker {
  position: absolute; inset-inline: 0; min-block-size: 4px; padding: 0; border: 0; border-radius: 2px;
  cursor: pointer; background: var(--_ov-chg); opacity: 0.85;
}
.rst-diff-marker[data-status="added"] { background: var(--_ov-add); }
.rst-diff-marker[data-status="removed"] { background: var(--_ov-del); }
.rst-diff-marker:hover, .rst-diff-marker[data-current] { opacity: 1; transform: scaleX(1.35); z-index: 1; }

.rst-diff :is(ins, del)[data-rst-diff] { color: inherit; border-radius: 3px; padding-block: 0.1em; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.rst-diff ins[data-rst-diff] { background: var(--_add-inline); text-decoration: none; }
.rst-diff del[data-rst-diff] { background: var(--_del-inline); text-decoration: line-through; text-decoration-color: var(--_del); text-decoration-thickness: 0.09em; unicode-bidi: isolate; }
.rst-diff del[data-rst-diff]:has(+ ins) { margin-inline: 0.12em; }
.rst-diff :is(ins, del)[data-rst-diff] { padding-inline: 0.12em; }
.rst-diff [data-rst-diff="format"] > input { outline: 2px solid var(--_mod); outline-offset: 2px; }
.rst-diff span[data-rst-diff="format"] { background: color-mix(in srgb, var(--_mod) 22%, transparent); border-block-end: 2px dotted var(--_mod); border-radius: 3px; }
.rst-diff :not(span, ins, del)[data-rst-diff="added"] { background: var(--_add-bg); box-shadow: 0 0 0 0.3em var(--_add-bg); border-radius: 2px; }
.rst-diff :not(span, ins, del)[data-rst-diff="removed"] { background: var(--_del-bg); box-shadow: 0 0 0 0.3em var(--_del-bg); border-radius: 2px; }
.rst-diff .rst-content tbody tr[data-rst-diff="added"] { background: var(--_add-bg); }
.rst-diff .rst-content tbody tr[data-rst-diff="removed"] { background: var(--_del-bg); }
.rst-diff .rst-content :is(td, th)[data-rst-diff="changed"] { background: var(--_chg-bg); }
.rst-diff .rst-content table[data-rst-diff] :is(th, tbody tr:nth-child(2n)),
.rst-diff .rst-content tr[data-rst-diff] > th { background: transparent; }
.rst-diff :is(li, tr, td, th)[data-rst-diff] { box-shadow: none; }
.rst-diff :not(span, ins, del)[data-rst-diff="removed"] { color: color-mix(in srgb, var(--_fg) 86%, transparent); }
.rst-diff pre:has(> code > [data-rst-diff-line]) { padding-inline: 0; }
.rst-diff [data-rst-diff-line] { display: block; inline-size: max-content; min-inline-size: 100%; padding-inline: 2rem 1rem; position: relative; }
.rst-diff [data-rst-diff-line]::before { position: absolute; inset-inline-start: 0.8rem; color: var(--_muted); user-select: none; }
.rst-diff [data-rst-diff-line="added"]::before { content: "+" / ""; color: var(--_add); }
.rst-diff [data-rst-diff-line="removed"]::before { content: "\\2212" / ""; color: var(--_del); }
.rst-diff [data-rst-diff-line] :is(ins, del) { padding-block: 0; text-decoration: none !important; }
.rst-diff [data-rst-diff-line="added"] { background: var(--_add-bg); }
.rst-diff [data-rst-diff-line="removed"] { background: var(--_del-bg); }
.rst-diff [data-rst-diff-label] {
  white-space: nowrap; font-weight: 400; margin-inline-start: 0.35em; padding-inline: 0.45em; border-radius: 999px; font-size: 0.75rem; line-height: 1.6;
  color: color-mix(in srgb, var(--_mod) 80%, var(--_fg)); background: color-mix(in srgb, var(--_mod) 14%, transparent); vertical-align: 0.15em; user-select: none;
}
/* A word joiner keeps the label on the line of the word it explains. */
.rst-diff [data-rst-diff-label]::before { content: "\\2060"; }

.rst-diff-bar {
  position: sticky; inset-block-start: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; padding: 0.4rem 1rem;
  font: 0.8125rem/1.6 var(--rst-font-sans, "Vazirmatn", "Vazir", "Noto Sans Arabic", "Segoe UI", Tahoma, system-ui, sans-serif); color: var(--rst-fg, #1f2328);
  background: var(--rst-bar-bg, var(--rst-surface, #f6f8fa)); border-block-end: 1px solid var(--rst-border, #d8dee4);
}
.rst-diff-bar[hidden] { display: none; }
.rst-diff-bar button { padding: 0.1rem 0.6rem; border: 0; border-radius: 5px; background: none; color: inherit; font: inherit; cursor: pointer; }
.rst-diff-bar button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 10%, transparent); }
.rst-diff-bar button:disabled { opacity: 0.4; cursor: default; }
.rst-diff :is(.rst-diff-bar button, .rst-diff-fold):focus-visible { outline: 2px solid var(--rst-accent, #0b7285); outline-offset: 1px; }
.rst-diff-count { font-weight: 600; font-variant-numeric: tabular-nums; }
.rst-diff-bar .rst-diff-hidden { color: var(--_mod); }
.rst-diff-bar button.rst-diff-hidden { text-decoration: underline; text-underline-offset: 0.25em; }
.rst-diff-steps { margin-inline-start: auto; }
.rst-diff-layouts { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: color-mix(in srgb, currentColor 8%, transparent); }
.rst-diff-bar .rst-diff-layouts [aria-pressed="true"] { background: var(--rst-bg, #fff); color: var(--rst-accent, #0b7285); }
.rst-diff { container-type: inline-size; }
@container (max-width: 40rem) {
  .rst-diff[data-layout="split"] .rst-diff-row { grid-template-columns: minmax(0, 1fr); row-gap: 0; }
  .rst-diff[data-layout="split"] .rst-diff-row:not([data-status="same"]) { margin-block: 1.25rem; }
  .rst-diff-row[data-status="same"] > .rst-diff-cell:first-child, .rst-diff-heads { display: none !important; }
}
@media (forced-colors: active) {
  .rst-diff ins[data-rst-diff] { text-decoration: underline double; }
  .rst-diff [data-rst-diff-line="added"], .rst-diff [data-rst-diff="added"] { border-inline-start: 4px double; }
  .rst-diff [data-rst-diff-line="removed"], .rst-diff [data-rst-diff="removed"] { border-inline-start: 4px dotted; }
  .rst-diff-marker, .rst-diff-marker[data-status] { background: Highlight; forced-color-adjust: none; }
}
`;
