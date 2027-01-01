export const outlineCss = /* css */ `
@layer raasta {
[data-rst-outline-host] { display: flex; position: relative; }
[data-rst-outline-host] > .rst-preview { flex: 1; min-width: 0; }
.rst-outline {
  --edge: color-mix(in srgb, currentColor 14%, transparent);
  --ink: var(--rst-fg, CanvasText);
  --quiet: color-mix(in srgb, var(--ink) 76%, var(--rst-bg, Canvas));
  display: flex;
  flex: none;
  flex-direction: column;
  align-self: flex-start;
  box-sizing: border-box;
  width: min(244px, 30%);
  max-height: calc(100% - 20px);
  margin: 10px;
  color: var(--quiet);
  font-size: 13px;
}
.rst-body > .rst-outline, [data-rst-outline-host] > .rst-outline:dir(rtl) { order: 1; }
.rst-outline-header { display: flex; align-items: center; gap: 6px; padding: 5px; }
.rst-outline-header span { flex: 1; font-weight: 600; color: var(--ink); }
.rst-outline-panel { min-height: 0; overflow: auto; scrollbar-width: thin; padding: 2px 6px 6px; }
.rst-outline ol { list-style: none; margin: 0; padding: 0; }
.rst-outline li { display: grid; grid-template-columns: 20px minmax(0, 1fr); align-items: center; }
.rst-outline ol ol { grid-column: 1 / -1; padding-inline-start: 6px; margin-inline-start: 9px; border-inline-start: 1px solid var(--edge); }
.rst-outline button {
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
  height: 28px;
}
.rst-outline-header button { width: 28px; }
.rst-outline[data-open="false"] .rst-outline-toggle { background: var(--rst-bg, Canvas); }
.rst-outline-header svg { width: 18px; height: 18px; }
.rst-outline-pin[aria-pressed="false"] svg { transform: rotate(38deg); }
.rst-outline-pin[aria-pressed="true"] svg { fill: currentColor; }
.rst-outline button:hover { background: var(--rst-surface-2, #8882); }
.rst-outline button:focus-visible { outline: 2px solid var(--rst-outline-focus, currentColor); outline-offset: -2px; }
.rst-outline .rst-outline-item {
  display: block;
  grid-column: 2;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  padding-inline: 8px;
  margin-block: 1px;
}
.rst-outline button[aria-current] { background: color-mix(in srgb, var(--ink) 9%, transparent); color: var(--ink); font-weight: 600; }
.rst-outline-branch::before { content: ""; width: 5px; height: 5px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); opacity: .75; }
.rst-outline-branch[aria-expanded="false"]::before { transform: rotate(-45deg); }
.rst-outline-branch:dir(rtl)[aria-expanded="false"]::before { transform: rotate(135deg); }
.rst-outline .rst-outline-empty { display: block; padding: 8px; color: var(--rst-fg-muted, inherit); }
.rst-outline[data-layout="floating"] {
  position: absolute;
  z-index: 4;
  top: 0;
  inset-inline-start: 0;
  width: min(244px, calc(100% - 20px));
  max-height: min(70vh, calc(100% - 20px));
}
.rst-outline[data-overlay="true"][data-open="true"] {
  background: var(--rst-bg, Canvas);
  border: 1px solid var(--edge);
  border-radius: var(--rst-radius, 8px);
  box-shadow: var(--rst-shadow, 0 4px 16px #0002);
}
.rst-body > .rst-outline[data-layout="floating"] { inset-inline-start: auto; inset-inline-end: 0; }
:is(.rst-body,[data-rst-outline-host]):has(> .rst-outline[data-layout="top"]) { flex-direction: column; }
.rst-outline[data-layout="top"][data-open] { order: -1; width: calc(100% - 20px); max-height: min(12rem, 32vh); }
.rst-editor[data-sized="true"] .rst-outline[data-layout="top"] { max-height: 32%; }
.rst-outline[data-open="false"][data-layout] { width: auto; margin: 2px; }
.rst-outline[data-open="false"] .rst-outline-header { padding: 1px; }
.rst-outline[data-open="false"] :is(span, .rst-outline-pin) { display: none; }
[data-rst-outline-host] .rst-outline[data-open="false"] { position: absolute; z-index: 2; top: 0; inset-inline-start: 0; }
}
`;
