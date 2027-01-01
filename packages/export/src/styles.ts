export const workspaceCss = /* css */ `
@layer raasta {
  .rst-export-dialog::backdrop { background: rgb(0 0 0 / 28%); }
  .rst-export {
    height: 100%; min-height: 320px;
    color: var(--rst-fg); background: var(--rst-bg);
    font: var(--rst-ui-font-size)/1.45 system-ui, sans-serif;
    display: grid; grid-template-rows: auto minmax(0,1fr);
    direction: ltr; container-type: inline-size;
  }
  .rst-export *, .rst-export *::before, .rst-export *::after { box-sizing: border-box; }
  .rst-export svg {
    width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.9;
    stroke-linecap: round; stroke-linejoin: round;
  }
  .rst-export .rst-dialog-symbol svg { width: 20px; height: 20px; }
  .rst-export-dialog .rst-dialog-header { padding-right: 54px; }
  .rst-export-title { display: grid; min-width: 0; }
  .rst-export .rst-dialog-title { letter-spacing: -.02em; }
  .rst-export-title small { color: var(--rst-fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: .75rem; }
  .rst-export output {
    display: flex; align-items: center; gap: 6px; font-size: .75rem;
    font-variant-numeric: tabular-nums; margin-right: auto;
  }
  .rst-export[data-state=error] output, .rst-export p { color: var(--rst-warning); }
  .rst-export[data-state=loading] output::before {
    content: ""; flex: none; width: 12px; height: 12px; border-radius: 50%;
    border: 2px solid var(--rst-border); border-top-color: var(--rst-accent);
  }
  .rst-export button { font-family: inherit; justify-content: center; }
  .rst-export .rst-btn { font-size: inherit; min-height: 35px; }
  .rst-export .rst-btn-primary { font-weight: 600; }
  .rst-export button:disabled { opacity: .45; cursor: default; }
  .rst-export :focus-visible, .rst-export-close:focus-visible { outline: none; box-shadow: var(--rst-focus-ring); }
  .rst-export main { display: grid; grid-template-columns: 328px minmax(0,1fr); min-height: 0; }
  .rst-export :is(aside,article) { overflow: auto; overflow-anchor: none; overscroll-behavior: contain; scrollbar-width: thin; }
  .rst-export aside { padding: 0 16px 16px; border-right: 1px solid var(--rst-border); }
  .rst-export details + details { border-top: 1px solid var(--rst-border); }
  .rst-export summary {
    list-style: none; display: flex; align-items: center; gap: 8px; cursor: pointer;
    min-height: 48px; font-weight: 650; letter-spacing: -.01em;
  }
  .rst-export summary::-webkit-details-marker { display: none; }
  .rst-export summary svg { color: var(--rst-fg-muted); }
  .rst-export summary:hover svg:first-child { color: var(--rst-accent); }
  .rst-export summary svg:last-child { margin-left: auto; }
  .rst-export details[open] summary svg:last-child { transform: rotate(180deg); }
  .rst-export details > div { padding-bottom: 16px; }
  .rst-export details > div > button { width: 100%; margin-top: 8px; min-height: 30px; height: 30px; font-size: .75rem; font-weight: 500; }
  .rst-export .rst-mode-switch { display: flex; }
  .rst-export .rst-mode-btn { flex: 1; gap: 6px; font-size: .8125rem; font-weight: 500; }
  .rst-export label { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: .8125rem; font-weight: 400; color: color-mix(in srgb, var(--rst-fg) 65%, var(--rst-fg-muted)); }
  .rst-export label:not(:first-child), .rst-export fieldset { margin-top: 10px; }
  .rst-export .rst-input { font-size: .8125rem; font-weight: 500; }
  .rst-export-select { position: relative; width: 58%; }
  .rst-export-select svg { position: absolute; right: 9px; top: 11px; pointer-events: none; color: var(--rst-fg-muted); }
  .rst-export select { padding-right: 26px; appearance: none; cursor: pointer; text-overflow: ellipsis; }
  .rst-export input[type=number] { width: 58%; font-variant-numeric: tabular-nums; }
  .rst-export input[type=number]:invalid { border-color: var(--rst-danger); }
  .rst-export input[type=checkbox] { width: 16px; height: 16px; margin: 0; accent-color: var(--rst-accent); cursor: pointer; }
  .rst-export fieldset { border: 0; padding: 0; min-width: 0; margin-inline: 0; }
  .rst-export fieldset:disabled { opacity: .5; }
  .rst-export fieldset:disabled :is(input,select,.rst-export-color) { cursor: not-allowed; }
  .rst-export-colors { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; margin-top: 14px; }
  .rst-export .rst-export-colors label { flex-direction: column; align-items: start; margin: 0; }
  .rst-export .rst-export-color { display: flex; width: 58%; align-items: center; gap: 6px; padding: 5px 7px; cursor: pointer; }
  .rst-export-color span { font-size: .6875rem; text-transform: uppercase; font-variant-numeric: tabular-nums; }
  .rst-export .rst-export-colors .rst-export-color { width: 100%; }
  .rst-export input[type=color] { width: 17px; height: 17px; flex: none; border: 0; border-radius: 4px; outline: 1px solid var(--rst-border); padding: 0; cursor: pointer; overflow: hidden; }
  .rst-export input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
  .rst-export input[type=color]::-webkit-color-swatch { border: 0; }
  .rst-export input[type=color]::-moz-color-swatch { border: 0; }
  .rst-export p { font-size: .75rem; overflow-wrap: anywhere; }
  .rst-export-stage {
    position: relative; min-height: 0; display: grid; grid-template: minmax(0,1fr) auto / minmax(0,1fr);
    overflow: hidden; background: var(--rst-surface-2);
  }
  .rst-export article { padding: 24px clamp(26px,5cqw,68px) 0; scrollbar-gutter: stable both-edges; }
  .rst-export article > div {
    position: relative; margin: 0 auto 24px; width: var(--rst-export-width,100%);
    box-shadow: var(--rst-shadow); background: var(--rst-bg);
  }
  .rst-export canvas { display: block; width: 100%; height: auto; }
  .rst-export nav[hidden] { display: none; }
  .rst-export nav { justify-content: center; gap: 2px; padding: 4px; }
  .rst-export nav span { min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; }
  .rst-export nav button { height: 28px; }
  .rst-export-paper[data-pending] { overflow: hidden; }
  .rst-export-paper[data-pending] canvas { visibility: hidden; }
  .rst-export-paper[data-pending]::before {
    content: "";
    position: absolute;
    inset: 9%;
    --line: linear-gradient(var(--rst-surface-2) 0 0);
    --copy: repeating-linear-gradient(var(--rst-surface-2) 0 9%, transparent 9% 25%);
    background: var(--line) 0 0 / 54% 3.4%, var(--line) 0 7% / 25% 1.3%,
      var(--copy) 0 16% / 100% 14%, var(--line) 0 33% / 68% 1.3%,
      var(--line) 0 41% / 100% 21%, var(--line) 0 66% / 39% 2.5%,
      var(--copy) 0 84% / 100% 14%, var(--line) 0 89% / 73% 1.3%;
    background-repeat: no-repeat;
  }
  .rst-export[data-state=loading] article[data-rendered] { opacity: .68; }
  .rst-export[data-state=loading] .rst-export-stage::after {
    content: "";
    position: absolute;
    top: 0;
    width: 100%;
    height: 3px;
    background: var(--rst-accent);
    pointer-events: none;
  }
  .rst-export article > .rst-export-problem { padding: 20px; max-width: 380px; border-radius: var(--rst-radius); }
  @container (max-width: 760px) {
    .rst-export main { grid-template-columns: minmax(0,1fr); grid-template-rows: 52% 48%; }
    .rst-export-stage { grid-row: 1; }
    .rst-export aside { border-top: 1px solid var(--rst-border); padding-inline: 16px; }
    .rst-export header { gap: 6px; padding-left: 12px; }
    .rst-export-dialog .rst-export header { padding-right: 53px; }
    .rst-export-title small, .rst-export .rst-dialog-symbol { display: none; }
    .rst-export-title strong { font-size: 15px; white-space: nowrap; }
    .rst-export article { padding: 16px 18px 0; scrollbar-gutter: auto; }
    .rst-export nav:not([hidden]) { gap: 0; padding: 4px; }
    .rst-export nav span { min-width: 41px; font-size: 12px; }
    .rst-export nav i { margin: 0 4px; }
    .rst-export header button:last-child { padding: 9px 12px; font-size: 13px; }
    .rst-export output { max-width: 36%; padding: 4px 7px; font-size: 11px; }
    .rst-export[data-state=loading] .rst-export-title { display: none; }
  }
  @container (max-width: 540px) {
    .rst-export header button svg { display: none; }
    .rst-export .rst-export-title { display: none; }
    .rst-export output { max-width: 50%; }
    .rst-export button.rst-export-reset { display: inline-flex; padding-inline: 5px; font-size: 12px; }
    .rst-export .rst-export-colors { gap: 4px; }
    .rst-export-colors .rst-export-color { padding-inline: 4px; gap: 3px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .rst-export summary svg { transition: transform .18s ease; }
    .rst-export details[open] > div { animation: rst-export-page .16s ease-out; }
    .rst-export :is(button,article,fieldset) { transition: opacity .15s, background-color .12s, color .12s, transform .15s; }
    .rst-export button:enabled:active { transform: scale(.97); }
    .rst-export[data-state=loading] output::before { animation: rst-export-spin .78s linear infinite; }
    .rst-export[data-state=loading] .rst-export-stage::after {
      width: 42%;
      background: linear-gradient(90deg, transparent, var(--rst-accent), transparent);
      animation: rst-export-move 1.35s ease-in-out infinite;
    }
    .rst-export-paper[data-pending]::after {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(103deg, transparent 24%, color-mix(in srgb, var(--rst-bg) 75%, transparent) 50%, transparent 76%);
      animation: rst-export-move 1.6s ease-in-out infinite;
    }
    .rst-export-paper:not([data-pending]) canvas { animation: rst-export-page .19s ease-out; }
    @keyframes rst-export-spin { to { transform: rotate(360deg); } }
    @keyframes rst-export-move { from { transform: translateX(-100%); } to { transform: translateX(240%); } }
    @keyframes rst-export-page { from { opacity: .65; } }
  }
}
`;
