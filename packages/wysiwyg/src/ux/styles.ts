/** Editing-UX stylesheet (menus, popovers, table controls, invisibles, handles). */
export const uxCss = /* css */ `
@layer raasta {
  .rst-slash-menu,
  .rst-bubble-menu,
  .rst-link-popover,
  .rst-table-controls,
  .rst-block-menu {
    position: absolute;
    z-index: 30;
    box-sizing: border-box;
    background: var(--rst-surface, #fff);
    color: var(--rst-fg, #1f2328);
    border: 1px solid var(--rst-border, #d0d7de);
    border-radius: var(--rst-radius, 8px);
    box-shadow: var(--rst-shadow, 0 8px 24px rgba(0, 0, 0, 0.14));
    font-family: var(--rst-font-sans, system-ui, sans-serif);
    font-size: 0.875rem;
    line-height: 1.4;
    max-width: min(22rem, calc(100% - 8px));
  }
  .rst-slash-menu[hidden],
  .rst-bubble-menu[hidden],
  .rst-link-popover[hidden],
  .rst-table-controls[hidden],
  .rst-block-menu[hidden],
  .rst-block-handle[hidden] {
    display: none;
  }

  .rst-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-width: 1.875rem;
    height: 1.875rem;
    padding: 0 0.375rem;
    border: 0;
    border-radius: calc(var(--rst-radius, 8px) - 3px);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .rst-btn:hover:not(:disabled) { background: var(--rst-surface-2, #f3f4f6); }
  .rst-btn:focus-visible { outline: 2px solid var(--rst-focus-ring, var(--rst-accent, #2563eb)); outline-offset: 1px; }
  .rst-btn[aria-pressed="true"] { background: var(--rst-accent, #2563eb); color: var(--rst-accent-fg, #fff); }
  .rst-btn:disabled { opacity: 0.4; cursor: default; }
  .rst-btn-primary { background: var(--rst-accent, #2563eb); color: var(--rst-accent-fg, #fff); padding: 0 0.75rem; }
  .rst-btn-primary:hover:not(:disabled) { background: var(--rst-accent, #2563eb); filter: brightness(1.08); }
  .rst-icon { width: 1rem; height: 1rem; flex: none; }
  .rst-icon-text { width: auto; min-width: 1rem; font-size: 0.75rem; font-weight: 700; text-align: center; }
  /* Logical left/right icons in table controls follow the table's visual order. */
  .rst-table-controls[data-table-dir="rtl"] .rst-mirror .rst-icon { transform: scaleX(-1); }

  /* Slash menu */
  .rst-slash-menu {
    width: 17rem;
    max-height: min(20rem, 60vh);
    overflow-y: auto;
    padding: 0.25rem;
    overscroll-behavior: contain;
  }
  .rst-slash-group {
    padding: 0.5rem 0.5rem 0.25rem;
    font-size: 0.75rem;
    color: var(--rst-fg-muted, #57606a);
    user-select: none;
  }
  .rst-slash-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.5rem;
    border-radius: calc(var(--rst-radius, 8px) - 3px);
    cursor: pointer;
    user-select: none;
  }
  .rst-slash-item[aria-selected="true"] { background: var(--rst-surface-2, #eef2ff); }
  .rst-slash-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid var(--rst-border, #d0d7de);
    border-radius: calc(var(--rst-radius, 8px) - 3px);
    background: var(--rst-bg, #fff);
    flex: none;
  }
  .rst-slash-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rst-slash-empty { padding: 0.5rem; color: var(--rst-fg-muted, #57606a); }

  /* Bubble menu & table controls */
  .rst-bubble-menu,
  .rst-table-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.125rem;
    padding: 0.1875rem;
    max-width: calc(100% - 8px);
  }
  .rst-table-controls-group { display: inline-flex; gap: 0.125rem; }
  .rst-table-controls-group + .rst-table-controls-group {
    border-inline-start: 1px solid var(--rst-border, #d0d7de);
    padding-inline-start: 0.125rem;
  }

  /* Link popover */
  .rst-link-popover {
    width: min(21rem, calc(100% - 10px));
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--rst-bg, white);
    border-radius: calc(var(--rst-radius, 8px) + 5px);
    box-shadow: var(--rst-shadow, 0 8px 24px rgb(0 0 0 / 14%)), 0 12px 30px rgb(0 0 0 / 10%);
  }
  @keyframes rst-link-in { from { opacity: 0; transform: translateY(3px); } }
  @media (prefers-reduced-motion: no-preference) {
    .rst-link-popover { animation: rst-link-in 130ms ease-out; }
  }
  .rst-link-heading { display: flex; gap: 8px; align-items: center; font-weight: 650; margin-bottom: 4px; }
  .rst-link-heading .rst-icon { color: var(--rst-accent, #2563eb); }
  .rst-link-preview { padding: 6px; display: flex; align-items: center; gap: 0.25rem; }
  .rst-link-preview[hidden], .rst-link-form[hidden], .rst-link-error[hidden] { display: none; }
  .rst-link-href {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--rst-accent, #2563eb);
    unicode-bidi: isolate;
    padding-inline: 0.25rem;
  }
  .rst-link-form { display: grid; grid-template-columns: minmax(0, 1fr); padding: 16px; gap: 6px; }
  .rst-link-form .rst-input { min-width: 0; }
  .rst-link-form .rst-input + label { margin-top: 5px; }
  .rst-link-form label { font-size: 0.75rem; color: var(--rst-fg-muted, #57606a); }
  .rst-input {
    box-sizing: border-box;
    width: 100%;
    padding: 0.375rem 0.5rem;
    border: 1px solid var(--rst-border, #d0d7de);
    border-radius: calc(var(--rst-radius, 8px) - 3px);
    background: var(--rst-bg, #fff);
    color: inherit;
    font: inherit;
  }
  .rst-input:focus { outline: 2px solid var(--rst-focus-ring, var(--rst-accent, #2563eb)); outline-offset: -1px; }
  .rst-input[aria-invalid="true"] { border-color: var(--rst-danger, #cf222e); }
  .rst-link-error { color: var(--rst-danger, #cf222e); font-size: 0.75rem; }
  .rst-link-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 8px; }
  .rst-link-actions [data-action="remove"] { margin-inline-end: auto; color: var(--rst-danger, #cf222e); }
  .rst-link-actions [hidden] { display: none; }
  .rst-link-preview .rst-btn { border-color: transparent; padding-inline: 5px; }

  /* Block handles */
  .rst-block-handle {
    position: absolute;
    z-index: 20;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.25rem;
    height: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--rst-fg-muted, #8c959f);
    cursor: grab;
  }
  .rst-block-handle:hover, .rst-block-handle:focus-visible { background: var(--rst-surface-2, #f3f4f6); color: var(--rst-fg, #1f2328); }
  .rst-block-menu { padding: 0.25rem; min-width: 12rem; display: grid; }
  .rst-block-menu-label { padding: 0.25rem 0.5rem; font-size: 0.75rem; color: var(--rst-fg-muted, #57606a); }
  .rst-block-menu-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.5rem;
    border: 0;
    border-radius: calc(var(--rst-radius, 8px) - 3px);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .rst-block-menu-item:hover, .rst-block-menu-item:focus-visible { background: var(--rst-surface-2, #f3f4f6); outline: none; }

  /* LTR islands never reorder surrounding RTL punctuation. */
  .ProseMirror code,
  .ProseMirror .rst-math-inline,
  .ProseMirror .rst-ltr-isolate,
  .ProseMirror [data-math-inline],
  .ProseMirror [data-raw-inline] {
    unicode-bidi: isolate;
    direction: ltr;
  }
  .ProseMirror a[href] { unicode-bidi: isolate; }
  /* Generated marks take part in bidi layout but are never selected, copied or saved. */
  .ProseMirror .rst-attached-ltr::before,
  .ProseMirror .rst-attached-ltr::after { content: "\\200e"; }
  .ProseMirror .rst-attached-rtl::before,
  .ProseMirror .rst-attached-rtl::after { content: "\\200f"; }
  .ProseMirror [dir] > li { text-align: start; }

  /* Directional BiDi boundary caret overlay in WYSIWYG mode. */
  .ProseMirror[data-bidi-caret="true"] {
    caret-color: transparent;
  }
  .rst-bidi-caret {
    position: absolute;
    z-index: 25;
    width: 1px;
    margin-left: -0.5px;
    background: var(--rst-accent, #2563eb);
    pointer-events: none;
    animation: rst-bidi-caret-blink-a 1.1s steps(2, start) infinite;
  }
  .rst-bidi-caret[data-blink="b"] {
    animation-name: rst-bidi-caret-blink-b;
  }
  .rst-bidi-caret[hidden] {
    display: none;
  }
  .rst-bidi-caret::after {
    content: "";
    position: absolute;
    top: 0;
    width: 5px;
    height: 6px;
    background: var(--rst-accent, #2563eb);
    pointer-events: none;
  }
  /* The side says where typed text appears; the head shows which way it grows (the run's direction). */
  .rst-bidi-caret[data-flag="right"]::after { left: 0; }
  .rst-bidi-caret[data-flag="left"]::after { left: -4px; }
  .rst-bidi-caret[data-flag=""]::after { display: none; }
  .rst-bidi-caret[data-dir="ltr"]::after { clip-path: polygon(100% 50%, 0 0, 0 100%); }
  .rst-bidi-caret[data-dir="rtl"]::after { clip-path: polygon(0 50%, 100% 0, 100% 100%); }
  @keyframes rst-bidi-caret-blink-a {
    0%, 50% { opacity: 1; }
    50.01%, 100% { opacity: 0; }
  }
  @keyframes rst-bidi-caret-blink-b {
    0%, 50% { opacity: 1; }
    50.01%, 100% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .rst-bidi-caret { animation: none; }
  }

  /* Invisible characters: zero-width marker that never changes caret geometry. */
  .rst-invisible { position: relative; }
  .rst-invisible::after {
    position: absolute;
    inset-block-start: -0.15em;
    inset-inline-start: -1px;
    width: 2px;
    height: 0.45em;
    border-radius: 1px;
    background: var(--rst-invisible, #e5534b);
    opacity: 0.75;
    content: "";
    pointer-events: none;
  }
  .rst-invisible[data-char="zwj"]::after { background: var(--rst-invisible, #e5534b); height: 0.3em; }
  .rst-invisible[data-char="nbsp"]::after {
    inset-block-start: auto;
    inset-block-end: 0.1em;
    inset-inline-start: 15%;
    width: 70%;
    height: 2px;
  }
  .rst-invisible[data-char="lrm"]::after,
  .rst-invisible[data-char="rlm"]::after,
  .rst-invisible[data-char="alm"]::after,
  .rst-invisible[data-char="lre"]::after,
  .rst-invisible[data-char="rle"]::after,
  .rst-invisible[data-char="pdf"]::after,
  .rst-invisible[data-char="lro"]::after,
  .rst-invisible[data-char="rlo"]::after,
  .rst-invisible[data-char="lri"]::after,
  .rst-invisible[data-char="rli"]::after,
  .rst-invisible[data-char="fsi"]::after,
  .rst-invisible[data-char="pdi"]::after {
    background: var(--rst-warning, #bf8700);
  }

  /* prosemirror-tables cell selection */
  .ProseMirror .selectedCell { position: relative; }
  .ProseMirror .selectedCell::after {
    position: absolute;
    inset: 0;
    background: var(--rst-selection, rgba(37, 99, 235, 0.15));
    content: "";
    pointer-events: none;
  }
}
`;
