export const outlineCss = /* css */ `
@layer raasta {
.rst-outline { font-size: 0.8125rem; color: var(--rst-fg, inherit); }
.rst-outline-panel { min-height: 0; overflow: auto; }
.rst-outline ol { list-style: none; margin: 0; padding: 0; }
.rst-outline li { display: grid; grid-template-columns: 20px minmax(0, 1fr); }
.rst-outline ol ol { grid-column: 1 / -1; padding-inline-start: 12px; }
.rst-outline button {
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 4px;
}
.rst-outline button:hover { background: var(--rst-surface-2, #8882); }
.rst-outline button:focus-visible { outline: 2px solid var(--rst-focus-ring, currentColor); outline-offset: -2px; }
.rst-outline .rst-outline-item {
  grid-column: 2;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.rst-outline button[aria-current] { background: var(--rst-accent, #0b7285); color: var(--rst-accent-fg, white); }
.rst-outline-branch::before { content: "⌄"; }
.rst-outline-branch[aria-expanded="false"]::before { content: "›"; }
.rst-outline-branch:dir(rtl)[aria-expanded="false"]::before { content: "‹"; }
.rst-outline .rst-outline-empty { display: block; padding: 4px; color: var(--rst-fg-muted, inherit); }
[data-rst-outline-host] { display: flex; position: relative; container: rst-outline-host / inline-size; }
[data-rst-outline-host] > .rst-preview { flex: 1; min-width: 0; }
[data-rst-outline-host] > .rst-outline { display: contents; }
[data-rst-outline-host] > .rst-outline[dir="rtl"] + .rst-preview { order: -1; }
[data-rst-outline-host] .rst-outline-toggle {
  position: absolute;
  z-index: 2;
  inset-inline-start: 2px;
  top: 2px;
  display: flex;
  background: var(--rst-bg, white);
}
[data-rst-outline-host] .rst-outline-panel {
  box-sizing: border-box;
  width: min(248px, 30%);
  padding: 6px;
  background: var(--rst-surface, #f6f8fa);
  border-inline-end: 1px solid var(--rst-border, #8884);
}
[data-rst-outline-host] .rst-outline-panel::before {
  display: block;
  content: attr(aria-label);
  padding-inline-start: 28px;
  font-weight: 600;
  margin-bottom: 10px;
}
[data-rst-outline-host] .rst-outline-list { max-height: calc(100% - 28px); overflow: auto; }
@container rst-outline-host (max-width: 760px) {
  [data-rst-outline-host] .rst-outline-panel {
    position: absolute;
    z-index: 1;
    inset-block: 0;
    inset-inline-start: 0;
    width: min(280px, 90%);
    box-shadow: var(--rst-shadow, 0 0 12px #0003);
  }
}
}
`;
