import { buildRendererCss } from "@raasta/renderer";
import * as source from "@raasta/source";
import * as wysiwyg from "@raasta/wysiwyg";

const LIGHT = `
  --rst-bg: #ffffff;
  --rst-surface: #f7f7f5;
  --rst-surface-2: #efeeea;
  --rst-fg: #1f2328;
  --rst-fg-muted: #6a6f76;
  --rst-border: #e1e0dc;
  --rst-accent: #0b7285;
  --rst-accent-fg: #ffffff;
  --rst-danger: #c92a2a;
  --rst-warning: #b35c00;
  --rst-success: #2b8a3e;
  --rst-selection: rgba(11, 114, 133, 0.18);
  --rst-code-bg: rgba(135, 131, 120, 0.13);
  --rst-shadow: 0 1px 2px rgba(15, 15, 15, 0.06), 0 8px 24px rgba(15, 15, 15, 0.1);
  --rst-focus-ring: 0 0 0 2px var(--rst-bg), 0 0 0 4px rgba(11, 114, 133, 0.55);
  --rst-invisible: #c9a227;
  color-scheme: light;`;

const DARK = `
  --rst-bg: #1b1c1f;
  --rst-surface: #232428;
  --rst-surface-2: #2c2e33;
  --rst-fg: #e6e6e3;
  --rst-fg-muted: #9a9ca1;
  --rst-border: #36383e;
  --rst-accent: #3bc9db;
  --rst-accent-fg: #0b1a1d;
  --rst-danger: #ff6b6b;
  --rst-warning: #ffa94d;
  --rst-success: #69db7c;
  --rst-selection: rgba(59, 201, 219, 0.25);
  --rst-code-bg: rgba(255, 255, 255, 0.08);
  --rst-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 10px 30px rgba(0, 0, 0, 0.45);
  --rst-focus-ring: 0 0 0 2px var(--rst-bg), 0 0 0 4px rgba(59, 201, 219, 0.6);
  --rst-invisible: #e8c95a;
  color-scheme: dark;`;

const SHELL_CSS = /* css */ `
.rst-editor {
${LIGHT}
  --rst-font-sans: "Vazirmatn", "Vazir", "Noto Sans Arabic", "Segoe UI", Tahoma, system-ui, sans-serif;
  --rst-font-mono: "JetBrains Mono", "Fira Code", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --rst-font-size: 1rem;
  --rst-line-height: 1.9;
  --rst-radius: 8px;
  --rst-content-max-width: 52rem;
  --rst-ui-font-size: 0.875rem;
  --rst-pad-inline: 2rem;
  --rst-pad-block: 1.5rem;
  container: rst-editor / inline-size;
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-height: var(--rst-min-height, 16rem);
  max-height: var(--rst-max-height, none);
  height: var(--rst-height, auto);
  background: var(--rst-bg);
  color: var(--rst-fg);
  border: 1px solid var(--rst-border);
  border-radius: var(--rst-radius);
  transition: border-color 0.15s, box-shadow 0.15s;
  font-family: var(--rst-font-sans);
  font-size: var(--rst-font-size);
  -webkit-text-size-adjust: 100%;
}
.rst-editor *, .rst-editor *::before, .rst-editor *::after { box-sizing: border-box; }
.rst-editor[data-theme="dark"] {${DARK}
}
@media (prefers-color-scheme: dark) {
  .rst-editor[data-theme="auto"] {${DARK}
  }
}
.rst-editor ::selection { background: var(--rst-selection); }
.rst-editor:focus-within:not([data-fullscreen="true"]) {
  border-color: color-mix(in srgb, var(--rst-accent) 65%, var(--rst-border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--rst-accent) 16%, transparent);
}
.rst-editor[data-fullscreen="true"] {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  max-height: none;
  height: auto;
  border-radius: 0;
  border: 0;
  box-shadow: none;
}
.rst-editor :is(button, a, input, select, textarea, summary, [role="menuitem"], [role="tab"], [role="separator"]):focus-visible {
  outline: none;
  box-shadow: var(--rst-focus-ring);
}
.rst-editor .ProseMirror:focus,
.rst-editor .ProseMirror:focus-visible,
.rst-editor .cm-content:focus,
.rst-editor .cm-content:focus-visible,
.rst-editor .cm-editor:focus,
.rst-editor .cm-editor:focus-visible,
.rst-editor .cm-editor.cm-focused {
  outline: none;
  box-shadow: none;
}
.rst-editor .rst-icon { width: 20px; height: 20px; flex: none; display: block; }
.rst-editor[dir="rtl"] .rst-icon-flip, .rst-editor [dir="rtl"] .rst-icon-flip { transform: scaleX(-1); }
.rst-editor button { font: inherit; color: inherit; }

/* toolbar ----------------------------------------------------------- */
.rst-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-block-end: 1px solid var(--rst-border);
  background: var(--rst-bar-bg, var(--rst-surface));
  border-start-start-radius: inherit;
  border-start-end-radius: inherit;
  font-size: var(--rst-ui-font-size);
  min-width: 0;
  position: sticky;
  top: 0;
  z-index: 3;
}
.rst-toolbar-items { display: flex; align-items: center; gap: 2px; flex: 1 1 auto; min-width: 0; overflow: hidden; }
.rst-toolbar-items > [data-overflowed="true"] {
  position: absolute;
  inset-inline-start: 0;
  visibility: hidden;
  pointer-events: none;
}
.rst-toolbar-end { display: flex; align-items: center; gap: 6px; flex: none; }
.rst-toolbar[data-overflow="wrap"] .rst-toolbar-items { flex-wrap: wrap; overflow: visible; }
.rst-toolbar[data-overflow="scroll"] .rst-toolbar-items { overflow-x: auto; scrollbar-width: thin; }
.rst-toolbar[data-variant="compact"] { padding: 4px 6px; }
.rst-toolbar[data-variant="compact"] .rst-toolbar-items { flex-wrap: nowrap; }
.rst-toolbar-btn, .rst-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 32px;
  height: 32px;
  padding: 0 6px;
  border: 0;
  border-radius: calc(var(--rst-radius) - 2px);
  background: transparent;
  color: var(--rst-fg-muted);
  cursor: pointer;
  flex: none;
  transition: background-color 0.12s, color 0.12s;
}
.rst-toolbar-btn:hover:not(:disabled), .rst-icon-btn:hover { background: var(--rst-surface-2); color: var(--rst-fg); }
.rst-toolbar-btn[aria-pressed="true"], .rst-toolbar-btn.rst-active, .rst-toolbar-btn[aria-expanded="true"] {
  background: color-mix(in srgb, var(--rst-accent) 14%, transparent);
  color: var(--rst-accent);
}
.rst-toolbar-btn:disabled { opacity: 0.38; cursor: default; }
.rst-toolbar-btn[hidden], .rst-toolbar-sep[hidden] { display: none; }
.rst-toolbar-dropdown .rst-icon + .rst-icon { width: 12px; height: 12px; margin-inline-start: -2px; }
.rst-toolbar-btn[data-command="toggleDir"] { gap: 4px; padding: 0 7px; }
.rst-dir-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.75em;
  height: 18px;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid var(--rst-border);
  background: var(--rst-bg);
  color: var(--rst-fg-muted);
  font-family: var(--rst-font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.rst-toolbar-btn[data-dir-override="rtl"] .rst-dir-badge,
.rst-toolbar-btn[data-dir-override="ltr"] .rst-dir-badge {
  border-color: color-mix(in srgb, var(--rst-accent) 55%, transparent);
  background: color-mix(in srgb, var(--rst-accent) 16%, transparent);
  color: var(--rst-accent);
}
.rst-source-options-btn { gap: 2px; }
.rst-toolbar-sep { width: 1px; height: 20px; margin: 0 4px; background: var(--rst-border); flex: none; }
.rst-mode-switch {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: var(--rst-radius);
  background: var(--rst-surface-2);
}
.rst-mode-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: calc(var(--rst-radius) - 2px);
  background: transparent;
  color: var(--rst-fg-muted);
  cursor: pointer;
  font-size: var(--rst-ui-font-size);
}
.rst-mode-btn .rst-icon { width: 16px; height: 16px; }
.rst-mode-btn[aria-pressed="false"]:hover { background: var(--rst-border); color: var(--rst-fg); }
.rst-mode-btn[aria-pressed="true"] { background: var(--rst-accent); color: var(--rst-accent-fg); }
@media (forced-colors: active) {
  .rst-mode-btn[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -2px; }
}
.rst-statusbar .rst-mode-switch { padding: 1px; }
.rst-statusbar .rst-mode-btn { height: 22px; width: 26px; }

/* menus & dialogs --------------------------------------------------- */
.rst-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 20; }
.rst-overlay > * { pointer-events: auto; }
.rst-menu {
  position: absolute;
  width: max-content;
  min-width: min(12rem, 100%);
  max-width: min(22rem, calc(100% - 16px));
  max-height: 22rem;
  overflow: auto;
  padding: 4px;
  background: var(--rst-bg);
  color: var(--rst-fg);
  border: 1px solid var(--rst-border);
  border-radius: var(--rst-radius);
  box-shadow: var(--rst-shadow);
  font-size: var(--rst-ui-font-size);
}
.rst-menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 32px;
  padding: 4px 8px;
  border: 0;
  border-radius: calc(var(--rst-radius) - 3px);
  background: transparent;
  text-align: start;
  cursor: pointer;
}
.rst-menu-item:hover:not(:disabled), .rst-menu-item:focus-visible { background: var(--rst-surface-2); box-shadow: none; }
.rst-menu-item[aria-pressed="true"] { color: var(--rst-accent); }
.rst-menu-item[aria-pressed="true"] .rst-icon { color: var(--rst-accent); }
.rst-menu-item:disabled { opacity: 0.4; cursor: default; }
.rst-menu-item .rst-icon { color: var(--rst-fg-muted); }
.rst-menu-label { flex: 1; }
.rst-menu-kbd, .rst-shortcuts kbd {
  font-family: var(--rst-font-mono);
  font-size: 0.75rem;
  color: var(--rst-fg-muted);
}
.rst-menu-h1 .rst-menu-label { font-size: 1.35em; font-weight: 700; }
.rst-menu-h2 .rst-menu-label { font-size: 1.2em; font-weight: 700; }
.rst-menu-h3 .rst-menu-label { font-size: 1.08em; font-weight: 600; }
.rst-menu-h4 .rst-menu-label, .rst-menu-h5 .rst-menu-label, .rst-menu-h6 .rst-menu-label { font-weight: 600; }
.rst-menu-row { display: flex; align-items: center; gap: 2px; min-height: 32px; padding-block: 2px; padding-inline: 8px 4px; }
.rst-menu-row .rst-menu-label { margin-inline-end: 12px; }
.rst-menu-row .rst-menu-item { width: auto; min-width: 32px; justify-content: center; }
.rst-menu-item[aria-disabled="true"] { opacity: 0.4; cursor: default; }
.rst-menu-sep { height: 1px; margin: 4px 6px; background: var(--rst-border); }
.rst-dialog {
  position: absolute;
  top: clamp(3.5rem, 12%, 6rem);
  inset-inline: 0;
  margin-inline: auto;
  width: min(27rem, calc(100% - 20px));
  max-height: calc(100% - clamp(3.5rem, 12%, 6rem) - 12px);
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--rst-bg);
  color: var(--rst-fg);
  border: 1px solid var(--rst-border);
  border-radius: calc(var(--rst-radius) + 6px);
  box-shadow: var(--rst-shadow), 0 16px 48px rgb(0 0 0 / 14%);
  font-size: var(--rst-ui-font-size);
  line-height: 1.5;
}
@keyframes rst-dialog-in { from { opacity: 0; transform: translateY(-5px); } }
@media (prefers-reduced-motion: no-preference) {
  .rst-dialog { animation: rst-dialog-in 150ms ease-out; }
}
.rst-dialog-wide { width: min(34rem, calc(100% - 16px)); }
.rst-dialog-header {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  background: var(--rst-bg);
  border-bottom: 1px solid var(--rst-border);
}
.rst-dialog-symbol {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: var(--rst-radius);
  background: color-mix(in srgb, var(--rst-accent) 11%, transparent);
  color: var(--rst-accent);
}
.rst-dialog-title { flex: 1; margin: 0; font-size: 1rem; font-weight: 650; overflow-wrap: anywhere; }
.rst-dialog-body { padding: 16px; }
.rst-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.rst-field { display: grid; gap: 6px; min-width: 0; }
.rst-field > span { font-weight: 550; font-size: 0.8125rem; }
.rst-input {
  min-width: 0;
  width: 100%;
  height: 38px;
  padding: 0 11px;
  border: 1px solid var(--rst-border);
  border-radius: var(--rst-radius);
  background: var(--rst-surface);
  color: var(--rst-fg);
  font: inherit;
}
.rst-input:focus { outline: none; border-color: var(--rst-accent); box-shadow: var(--rst-focus-ring); }
.rst-dialog-actions, .rst-notice-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.rst-dialog-actions { justify-content: flex-end; border-top: 1px solid var(--rst-border); padding-top: 14px; }
.rst-image-sources { display: flex; flex-wrap: wrap; gap: 8px; }
.rst-image-sources:empty { display: none; }
.rst-image-sources .rst-btn { flex: 1 1 auto; justify-content: center; }
.rst-dialog .rst-btn { height: auto; min-height: 35px; white-space: normal; padding-block: 6px; }
.rst-dialog .rst-btn-primary, .rst-link-actions .rst-btn-primary { color: var(--rst-accent-fg); font-weight: 600; }
.rst-spacer { flex: 1; }
.rst-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--rst-border);
  border-radius: calc(var(--rst-radius) - 2px);
  background: var(--rst-bg);
  color: var(--rst-fg);
  cursor: pointer;
  white-space: nowrap;
}
.rst-btn .rst-icon { width: 16px; height: 16px; }
.rst-btn:hover { background: var(--rst-surface); }
.rst-btn-primary { background: var(--rst-accent); border-color: var(--rst-accent); color: var(--rst-accent-fg); }
.rst-btn-primary:hover { background: color-mix(in srgb, var(--rst-accent) 88%, black); }
.rst-dialog-status { color: var(--rst-fg-muted); min-height: 1em; }
.rst-dialog-status:empty { display: none; }
.rst-form .rst-btn:disabled { opacity: 0.5; cursor: wait; }
.rst-dialog[data-dialog="component"] .rst-dialog-body { padding: 8px; }
.rst-component-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
.rst-component-option .rst-dialog-symbol { background: var(--rst-surface-2); color: var(--rst-fg-muted); }
.rst-component-option-label { font-weight: 600; }
.rst-component-option:hover .rst-dialog-symbol, .rst-component-option:focus-visible .rst-dialog-symbol { color: var(--rst-accent); }
.rst-component-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 10px;
  scroll-margin-top: 68px;
  border: 1px solid transparent;
  border-radius: var(--rst-radius);
  background: transparent;
  text-align: start;
  cursor: pointer;
}
.rst-component-option:hover, .rst-component-option:focus-visible { background: var(--rst-surface); border-color: var(--rst-border); }
.rst-component-option-text { overflow-wrap: anywhere; display: grid; flex: 1; min-width: 0; }
.rst-component-option-desc { color: var(--rst-fg-muted); font-size: 0.85em; }
.rst-component-option-tag { max-width: 36%; overflow-wrap: anywhere; border-radius: 5px; padding: 2px 5px; background: var(--rst-surface-2); font-family: var(--rst-font-mono); font-size: 0.75rem; color: var(--rst-fg-muted); }
.rst-empty { color: var(--rst-fg-muted); margin: 0; }
.rst-shortcuts { width: 100%; border-collapse: collapse; }
.rst-shortcuts th { text-align: start; font-weight: 400; padding: 5px 0; }
.rst-shortcuts td { text-align: end; padding: 5px 0; }
.rst-shortcuts tr + tr { border-top: 1px solid var(--rst-border); }
.rst-shortcuts kbd { display: inline-block; margin-inline-start: 4px; padding: 1px 6px; border: 1px solid var(--rst-border); border-radius: 4px; background: var(--rst-surface); }

/* notices ----------------------------------------------------------- */
.rst-notices { display: grid; gap: 6px; padding: 0 8px; }
.rst-notices:not(:empty) { padding-block: 8px 0; }
.rst-notice {
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--rst-warning) 40%, var(--rst-border));
  border-radius: var(--rst-radius);
  background: color-mix(in srgb, var(--rst-warning) 9%, var(--rst-bg));
  font-size: var(--rst-ui-font-size);
}
.rst-notice[data-tone="error"] { border-color: color-mix(in srgb, var(--rst-danger) 45%, var(--rst-border)); background: color-mix(in srgb, var(--rst-danger) 8%, var(--rst-bg)); }
.rst-notice[data-tone="info"] { border-color: var(--rst-border); background: var(--rst-surface); }
.rst-notice-main { display: flex; align-items: center; gap: 8px; }
.rst-notice-main > .rst-icon { color: var(--rst-warning); }
.rst-notice[data-tone="error"] .rst-notice-main > .rst-icon { color: var(--rst-danger); }
.rst-notice-msg { margin: 0; flex: 1; min-width: 0; }
.rst-notice-diags { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 2px; }
.rst-notice-diag {
  display: flex;
  gap: 8px;
  width: 100%;
  padding: 3px 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  text-align: start;
  cursor: pointer;
  font-size: 0.85em;
}
.rst-notice-diag:hover { background: var(--rst-surface-2); }
.rst-notice-line { color: var(--rst-fg-muted); white-space: nowrap; }
.rst-notice-diag-msg { direction: ltr; unicode-bidi: plaintext; font-family: var(--rst-font-mono); overflow-wrap: anywhere; }
.rst-notice .rst-btn { height: 28px; }
.rst-notice .rst-icon-btn { min-width: 28px; height: 28px; }

/* body & panes ------------------------------------------------------ */
.rst-body { position: relative; display: flex; flex: 1 1 auto; min-height: 0; }
.rst-main { position: relative; display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; min-height: 0; }
.rst-engine-host { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; min-height: 0; }
.rst-engine-host > * { flex: 1 1 auto; min-height: 0; }
.rst-editor[data-sized="true"] .rst-engine-host > * { overflow: auto; }
.rst-editor[data-sized="true"] .rst-engine-host .cm-editor { height: 100%; }
.rst-engine-host .cm-content { font-family: inherit; }
.rst-engine-host .ProseMirror {
  max-width: var(--rst-content-max-width);
  margin-inline: auto;
  padding: var(--rst-pad-block) var(--rst-pad-inline);
  outline: none;
}
.rst-editor[data-readonly="true"] .rst-engine-host { cursor: default; }

/* find and replace --------------------------------------------------- */
.rst-find-dock { position: sticky; z-index: 5; flex: none; height: 0; font-size: var(--rst-ui-font-size); }
.rst-find-dock[hidden] { display: none; }
.rst-find {
  position: absolute;
  top: 0;
  inset-inline-end: 18px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px;
  width: min(27rem, calc(100% - 24px));
  padding: 6px;
  background: var(--rst-surface);
  color: var(--rst-fg);
  border: 1px solid var(--rst-border);
  border-top: 0;
  border-radius: 0 0 var(--rst-radius) var(--rst-radius);
  box-shadow: var(--rst-shadow);
  line-height: 1.4;
}
.rst-find-row { grid-column: 2; display: flex; align-items: center; gap: 4px; min-width: 0; }
.rst-find:not([data-replace]) .rst-find-replace { display: none; }
.rst-find-field {
  display: flex;
  align-items: center;
  gap: 1px;
  flex: 1 1 auto;
  min-width: 0;
  height: 28px;
  padding-inline-end: 2px;
  border: 1px solid var(--rst-border);
  border-radius: calc(var(--rst-radius) - 3px);
  background: var(--rst-bg);
}
.rst-find-field:focus-within { border-color: var(--rst-accent); }
.rst-find-field:has([aria-invalid="true"]) { border-color: var(--rst-danger); }
.rst-find-field input {
  flex: 1 1 auto;
  min-width: 0;
  width: 0;
  height: 100%;
  padding: 0 8px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
}
.rst-editor .rst-find-field input:focus-visible { box-shadow: none; }
.rst-find-field input::placeholder { color: var(--rst-fg-muted); opacity: 1; }
.rst-find-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--rst-fg-muted);
  cursor: pointer;
}
.rst-find-btn[hidden] { display: none; }
.rst-find-btn .rst-icon { width: 16px; height: 16px; }
.rst-find-btn:hover { background: var(--rst-surface-2); color: var(--rst-fg); }
.rst-find-toggle { width: 24px; height: 22px; }
.rst-find-toggle span { font-family: var(--rst-font-mono); font-size: 0.75rem; line-height: 1.2; }
.rst-find-toggle[data-toggle="wholeWord"] span { border-bottom: 1px solid; }
.rst-find-toggle[aria-pressed="true"] { background: color-mix(in srgb, var(--rst-accent) 18%, transparent); color: var(--rst-accent); }
.rst-find-expander { grid-row: 1 / span 2; width: 18px; height: 100%; }
.rst-find:not([data-replace]) .rst-find-expander { grid-row: 1; }
.rst-find[data-replace] .rst-find-expander .rst-icon { transform: rotate(90deg); }
.rst-find-count { flex: none; min-width: 5.25rem; padding-inline: 4px; color: var(--rst-fg-muted); font-size: 0.75rem; white-space: nowrap; }
.rst-find-count[data-empty] { color: var(--rst-danger); }
.rst-find-actions { display: flex; flex: none; }
/* Lines up with the find field above, whose row also has the count and one more button. */
.rst-find-replace .rst-find-actions { width: calc(78px + 5.25rem + 4px); }
.rst-find-match { background-color: color-mix(in srgb, var(--rst-warning) 28%, transparent); border-radius: 2px; }
.rst-find-current {
  background-color: color-mix(in srgb, var(--rst-warning) 55%, transparent);
  outline: 1px solid var(--rst-warning);
  scroll-margin-block: min(8.5rem, 30vh);
}
.rst-find-match .rst-find-current { background-color: color-mix(in srgb, var(--rst-warning) 40%, transparent); }
/* CodeMirror marks other copies of the selected text, which here are matches already. */
.rst-find-dock:not([hidden]) + .rst-engine-host .cm-selectionMatch { background-color: transparent !important; }
.rst-island[data-collapsed][data-find-match] { outline: 2px solid color-mix(in srgb, var(--rst-warning) 55%, transparent); }

/* split -------------------------------------------------------------- */
.rst-split {
  --rst-split-ratio: 0.5;
  display: grid;
  grid-template-columns: minmax(0, calc(var(--rst-split-ratio) * 100%)) 6px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
}
.rst-split-tabs { display: none; }
.rst-split-pane { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.rst-split-preview { border-inline-start: 0; background: var(--rst-bg); }
.rst-split-preview .rst-preview {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: var(--rst-pad-block) var(--rst-pad-inline);
  outline: none;
}
.rst-editor:not([data-sized="true"]) .rst-split-source .rst-source > .cm-editor,
.rst-editor:not([data-sized="true"]) .rst-split-preview .rst-preview { max-height: 80vh; }
.rst-split-divider {
  position: relative;
  cursor: col-resize;
  background: var(--rst-border);
  background-clip: content-box;
  padding-inline: 2.5px;
  touch-action: none;
}
.rst-split-divider:hover, .rst-split[data-dragging] .rst-split-divider { background-color: var(--rst-accent); padding-inline: 1.5px; }
.rst-split[data-dragging] .rst-split-divider { z-index: 1; }
.rst-split[data-dragging] { user-select: none; cursor: col-resize; }
.rst-split[data-collapsed="true"] { display: flex; flex-direction: column; }
.rst-split[data-collapsed="true"] .rst-split-tabs {
  display: flex;
  gap: 2px;
  padding: 4px 8px;
  border-block-end: 1px solid var(--rst-border);
  background: var(--rst-bar-bg, var(--rst-surface));
}
.rst-split-tab {
  flex: 1;
  height: 30px;
  border: 0;
  border-radius: calc(var(--rst-radius) - 2px);
  background: transparent;
  color: var(--rst-fg-muted);
  cursor: pointer;
  font-size: var(--rst-ui-font-size);
}
.rst-split-tab[aria-selected="true"] { background: var(--rst-bg); color: var(--rst-fg); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); }
.rst-split[data-collapsed="true"] .rst-split-divider { display: none; }
.rst-split[data-collapsed="true"] .rst-split-pane { flex: 1 1 auto; }
.rst-split[data-collapsed="true"][data-tab="source"] .rst-split-preview,
.rst-split[data-collapsed="true"][data-tab="preview"] .rst-split-source { display: none; }

/* outline ------------------------------------------------------------ */
.rst-outline {
  position: absolute;
  inset-inline-end: 8px;
  top: 8px;
  z-index: 4;
  width: 14rem;
  max-height: calc(100% - 16px);
  display: flex;
  flex-direction: column;
  font-size: 0.8125rem;
  pointer-events: none;
}
.rst-outline > * { pointer-events: auto; }
.rst-outline-toggle { align-self: flex-end; opacity: 0.6; }
.rst-outline-toggle:hover { opacity: 1; }
.rst-outline-list {
  list-style: none;
  margin: 4px 0 0;
  padding: 6px;
  overflow: auto;
  background: color-mix(in srgb, var(--rst-bg) 88%, transparent);
  backdrop-filter: blur(6px);
  border: 1px solid var(--rst-border);
  border-radius: var(--rst-radius);
  opacity: 0.55;
  transition: opacity 0.15s;
}
.rst-outline:hover .rst-outline-list, .rst-outline:focus-within .rst-outline-list { opacity: 1; }
.rst-outline[data-open="false"] .rst-outline-list { display: none; }
.rst-outline-item {
  display: block;
  width: 100%;
  padding: 3px 6px;
  padding-inline-start: calc(6px + var(--rst-outline-depth, 0) * 12px);
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--rst-fg-muted);
  text-align: start;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rst-outline-list li { --rst-outline-depth: inherit; }
.rst-outline-item:hover { background: var(--rst-surface-2); color: var(--rst-fg); }
.rst-outline-empty { color: var(--rst-fg-muted); padding: 3px 6px; }

/* status bar ---------------------------------------------------------- */
.rst-statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 28px;
  padding: 2px 10px;
  border-block-start: 1px solid var(--rst-border);
  background: var(--rst-bar-bg, var(--rst-surface));
  color: var(--rst-fg-muted);
  font-size: 0.75rem;
  border-end-start-radius: inherit;
  border-end-end-radius: inherit;
  white-space: nowrap;
  overflow: hidden;
}
.rst-status-group { display: flex; align-items: center; gap: 12px; min-width: 0; }
.rst-status-item { overflow: hidden; text-overflow: ellipsis; }
.rst-status-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: inherit;
}
.rst-status-btn .rst-icon { width: 14px; height: 14px; }
.rst-status-btn:hover:not(:disabled) { background: var(--rst-surface-2); }
.rst-status-btn:disabled { cursor: default; }
.rst-status-btn[data-severity="error"] { color: var(--rst-danger); }
.rst-status-btn[data-severity="warning"] { color: var(--rst-warning); }
.rst-status-btn[data-severity="none"] .rst-icon { color: var(--rst-success); }
.rst-status-dir { font-weight: 500; }
.rst-status-dir[data-dir-override="rtl"],
.rst-status-dir[data-dir-override="ltr"] {
  color: var(--rst-accent);
  background: color-mix(in srgb, var(--rst-accent) 12%, transparent);
}
.rst-status-dir:hover:not(:disabled) { color: var(--rst-fg); }
.rst-status-dir[data-dir-override="rtl"]:hover:not(:disabled),
.rst-status-dir[data-dir-override="ltr"]:hover:not(:disabled) {
  color: var(--rst-accent);
  background: color-mix(in srgb, var(--rst-accent) 18%, transparent);
}
.rst-status-zwnj { padding: 0 6px; border-radius: 999px; border: 1px solid transparent; opacity: 0.45; }
.rst-status-zwnj[data-active="true"] { opacity: 1; color: var(--rst-accent); border-color: currentColor; }
.rst-statusbar[data-dirty="true"] [data-status="words"]::before { content: "•"; color: var(--rst-accent); margin-inline-end: 6px; }

/* presets -------------------------------------------------------------- */
.rst-editor.rst-preset-obsidian, .rst-editor.rst-preset-typora { --rst-pad-block: 2.5rem; }
.rst-editor.rst-preset-typora { border-color: transparent; }
.rst-editor.rst-preset-compact { --rst-pad-inline: 0.875rem; --rst-pad-block: 0.625rem; --rst-line-height: 1.75; }

/* container responsiveness ------------------------------------------- */
@container rst-editor (max-width: 899px) {
  .rst-editor { --rst-pad-inline: 1.25rem; --rst-pad-block: 1.25rem; }
  .rst-outline { width: 11rem; }
}
@container rst-editor (max-width: 640px) {
  .rst-mode-btn { width: 30px; }
  .rst-status-item[data-status="chars"], .rst-status-item[data-status="mode"] { display: none; }
  .rst-outline[data-open="true"] .rst-outline-list { box-shadow: var(--rst-shadow); }
}
@container rst-editor (max-width: 479px) {
  .rst-editor { --rst-pad-inline: 0.75rem; --rst-pad-block: 0.75rem; --rst-ui-font-size: 0.8125rem; }
  .rst-toolbar { padding: 4px; gap: 2px; }
  .rst-toolbar-btn { min-width: 30px; height: 30px; padding: 0 4px; }
  .rst-toolbar-sep { margin: 0 2px; }
  .rst-statusbar { gap: 8px; padding: 2px 6px; }
  .rst-status-group { gap: 8px; }
  .rst-status-item[data-status="dir"] { display: none; }
  .rst-dialog { top: 3rem; max-height: calc(100% - 3.5rem); }
  .rst-dialog-header { padding: 10px 12px; }
  .rst-dialog-body { padding: 12px; }
  .rst-component-option-tag { display: none; }
  .rst-find { inset-inline: 0; width: auto; border-inline: 0; border-radius: 0; }
  .rst-find-count { min-width: 3.5rem; }
  .rst-find-replace .rst-find-actions { width: calc(78px + 3.5rem + 4px); }
  .rst-outline { width: auto; max-width: calc(100% - 16px); }
}
`;

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export interface EditorCssOptions {
  /** Base URL serving KaTeX woff2 fonts; default = fonts bundled in `@raasta/renderer`; `false` omits `@font-face`. */
  katexFontsUrl?: string | false;
}

/** Full stylesheet with a custom KaTeX font location (VS Code webviews, offline, strict CSP). */
export function buildEditorCss(o: EditorCssOptions = {}): string {
  return [
    `@layer raasta {\n${SHELL_CSS}}\n`,
    buildRendererCss(o.katexFontsUrl),
    str((source as { sourceCss?: unknown }).sourceCss),
    str((wysiwyg as { wysiwygCss?: unknown }).wysiwygCss),
  ].join("\n");
}

/** Full stylesheet (theme variables + every package's CSS). */
export const editorCss: string = buildEditorCss();

const MARK = "__raasta";
type Injected = { css: string; nonce?: string };
const injected = new WeakMap<Document | ShadowRoot, Injected>();

function supportsAdopted(root: Document | ShadowRoot): boolean {
  try {
    return (
      "adoptedStyleSheets" in root && typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype
    );
  } catch {
    return false;
  }
}

export interface InjectStylesOptions extends EditorCssOptions {
  /** CSP nonce for the `<style>` fallback. */
  nonce?: string;
}

/**
 * Inject the editor stylesheet once per document / shadow root. Prefers constructable
 * `adoptedStyleSheets` (no inline `<style>`, so it works under strict CSP); falls back to
 * `<style data-raasta nonce=…>`.
 */
export function injectStyles(root?: Document | ShadowRoot, opts: InjectStylesOptions = {}): void {
  const target = root ?? (typeof document !== "undefined" ? document : undefined);
  if (!target) return;
  const css = opts.katexFontsUrl === undefined ? editorCss : buildEditorCss(opts);
  const prev = injected.get(target);
  if (prev && prev.css === css && prev.nonce === opts.nonce) return;
  if (supportsAdopted(target)) {
    const sheets = [...target.adoptedStyleSheets];
    let sheet = sheets.find((s) => (s as unknown as Record<string, unknown>)[MARK]);
    if (!sheet) {
      sheet = new CSSStyleSheet();
      (sheet as unknown as Record<string, unknown>)[MARK] = true;
      sheet.replaceSync(css);
      // Prepended so host sheets (also possibly adopted) keep precedence.
      target.adoptedStyleSheets = [sheet, ...sheets];
    } else if (!prev || prev.css !== css) sheet.replaceSync(css);
    injected.set(target, { css, nonce: opts.nonce });
    return;
  }
  const doc = target instanceof Document ? target : target.ownerDocument;
  const parent: ParentNode = target instanceof Document ? (target.head ?? target.documentElement) : target;
  let style = parent.querySelector<HTMLStyleElement>("style[data-raasta]");
  if (!style) {
    style = doc.createElement("style");
    style.setAttribute("data-raasta", "");
    if (opts.nonce) {
      style.nonce = opts.nonce;
      style.setAttribute("nonce", opts.nonce);
    }
    style.textContent = css;
    parent.insertBefore(style, parent.firstChild);
  } else {
    if (opts.nonce && style.nonce !== opts.nonce) {
      style.nonce = opts.nonce;
      style.setAttribute("nonce", opts.nonce);
    }
    if (style.textContent !== css) style.textContent = css;
  }
  injected.set(target, { css, nonce: opts.nonce });
}

/**
 * Theme bridge: map host CSS variables (or literal values) onto Raasta's `--rst-*` variables.
 * Apply the result to `editor.root` with `applyTheme` (the root defines its own defaults, so values set
 * on an ancestor would be shadowed), or write an unlayered `.rst-editor { … }` rule. E.g. in a VS Code webview:
 *
 * ```ts
 * themeFromCssVariables({ bg: "--vscode-editor-background", fg: "--vscode-editor-foreground" })
 * // → { "--rst-bg": "var(--vscode-editor-background)", "--rst-fg": "var(--vscode-editor-foreground)" }
 * ```
 * Keys may be given with or without the `--rst-` prefix; values starting with `--` become `var(…)`.
 */
export function themeFromCssVariables(map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (!v) continue;
    const key = k.startsWith("--") ? k : `--rst-${k}`;
    out[key] = v.startsWith("--") ? `var(${v})` : v;
  }
  return out;
}

/** Applies a `themeFromCssVariables` result through CSSOM (allowed under strict CSP). */
export function applyTheme(el: HTMLElement, vars: Record<string, string>): void {
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
}

/** Ready-made mapping for VS Code webviews (`body` exposes `--vscode-*` variables). */
export const VSCODE_THEME: Record<string, string> = {
  bg: "--vscode-editor-background",
  // The side bar may be dark next to a light editor, so its background does not suit the editor's text color.
  surface: "--vscode-editorWidget-background",
  "surface-2": "--vscode-list-hoverBackground",
  // VS Code gives the bars around an editor and its line numbers their own colors, not that of floating widgets.
  "bar-bg": "--vscode-editor-background",
  "gutter-bg": "--vscode-editorGutter-background",
  fg: "--vscode-editor-foreground",
  "fg-muted": "--vscode-descriptionForeground",
  // Many themes give panel borders the color of the background, where lines of a table would vanish.
  border: "var(--vscode-contrastBorder, color-mix(in srgb, var(--vscode-editor-foreground) 20%, transparent))",
  // The one accent that every theme keeps readable on the editor background, which makes that background readable on it.
  accent: "--vscode-textLink-foreground",
  "accent-fg": "--vscode-editor-background",
  danger: "--vscode-errorForeground",
  warning: "--vscode-editorWarning-foreground",
  success: "--vscode-charts-green",
  invisible: "--vscode-editorWarning-foreground",
  selection: "--vscode-editor-selectionBackground",
  "active-line": "--vscode-editor-lineHighlightBackground",
  "code-bg": "--vscode-textCodeBlock-background",
  shadow: "0 2px 8px var(--vscode-widget-shadow, transparent)",
  "focus-ring": "0 0 0 2px var(--vscode-focusBorder)",
  "font-mono": "--vscode-editor-font-family",
};
