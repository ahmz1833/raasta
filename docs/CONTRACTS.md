# Raasta — engineering contracts (Phase 0, locked)

Read this before touching any package. TypeScript contracts live in
`packages/core/src/types.ts` (public API) and `packages/wysiwyg/src/schema.ts`
(document model). Change them only additively; note every addition in your report.

## Toolchain

- pnpm 12 workspace (`~/.local/bin/pnpm`; prefix commands with `export PATH=$HOME/.local/bin:$PATH`).
- Packages export `src/index.ts` directly in dev (no build step needed for tests or the workbench);
  `pnpm pack` applies `publishConfig` and switches exports to `dist/`. The [release workflow](./RELEASING.md) publishes those exact archives to GitHub and npm. Run `pnpm build` to bundle JavaScript with
  `tsup` and generate declarations with `tsc`. TypeScript 7 no longer includes the compiler API used by tsup's declaration plugin.
- Unit tests: Vitest projects, colocated as `src/**/*.test.ts` or `test/**/*.test.ts`.
  Run one package: `npx vitest run --project <core|renderer|source|wysiwyg|editor|react>`.
  `core` runs in node; all others in jsdom.
- Type check: `npx tsc -p packages/<name> --noEmit`.
- E2E: Playwright (`apps/workbench/e2e`, chromium + firefox installed), served by the workbench on port 5174.
- **Dependencies are pre-installed.** Avoid adding packages. If unavoidable, run
  `pnpm --filter @raasta/<pkg> add <dep>` once, and mention it in your report.

## Code rules

- English only in code, identifiers, comments, logs, docs. Persian text only in
  `packages/core/src/i18n/fa.ts` and test fixtures.
- Comments are rare and explain *why*, never *what*.
- TypeScript strict, ESM, no framework dependencies outside `@raasta/react`.
- No `eval`, `new Function`, `innerHTML` with unsanitized input, or inline event handler attributes.

## Ownership (parallel tracks edit only their own directories)

| Track | Owns |
|---|---|
| A — Core | `packages/core/**` (except `types.ts` semantics, which are locked) |
| B — Source | `packages/source/**` |
| C — WYSIWYG | `packages/wysiwyg/**` |
| D — Shell | `packages/renderer/**`, `packages/editor/**`, `packages/react/**` |
| E — QA | `apps/workbench/**`, `playwright.config.ts` |

Shared exception: i18n keys may be *appended* to both `packages/core/src/i18n/en.ts` and `fa.ts` by any
track (use precise Edit calls, never rewrite the files). A unit test enforces key parity.

## Styling

- All classes are prefixed `rst-`. Each package exports its CSS as a TS string
  (`rendererCss`, `sourceCss`, `wysiwygCss`); `@raasta/editor` concatenates them into `editorCss`,
  injects it (`injectStyles`) and emits `dist/raasta.css` at build. No CSS files are imported from JS.
- CSS lives in `@layer raasta` so host styles can override without `!important`.
- Theme variables (set by the editor on `.rst-editor`; other packages read them as
  `var(--rst-x, <fallback>)` so they work standalone):
  `--rst-bg --rst-surface --rst-surface-2 --rst-fg --rst-fg-muted --rst-border --rst-accent
  --rst-accent-fg --rst-danger --rst-warning --rst-success --rst-selection --rst-code-bg
  --rst-font-sans --rst-font-mono --rst-font-size --rst-line-height --rst-radius
  --rst-content-max-width --rst-shadow --rst-focus-ring --rst-invisible`.
- Responsiveness uses container queries on `.rst-editor` (`container: rst-editor / inline-size`), never viewport media queries.

## Runtime contract between controller and engines

`@raasta/editor` owns one `EditorEngine` at a time (`wysiwyg` or `source`; split = source engine + renderer
preview). Engines are created with `EngineFactory(parent, value, ctx)` and must:

- call `ctx.onChange()` on every doc change (no payload; the controller pulls `getValue()` lazily and debounces);
- call `ctx.onSelectionChange(info)` on selection/doc changes;
- return `getValue()` that is **byte-identical to the input** when nothing was edited;
- handle the shared keymap from `@raasta/core` (`COMMAND_KEYS`, `MODE_KEYS`);
  `Mod-/` calls `ctx.requestMode("toggle-source" → source|wysiwyg)`;
- use `ctx.uploadFiles` for pasted/dropped files (the controller talks to `AssetAdapter`);
- never mutate code, inline code, math, URLs, JSX attributes, or raw islands during paste normalization;
- treat `options.readOnly` and `updateOptions()` live.

Mode switching (controller): `source → wysiwyg` first runs `pipeline.parse`; error diagnostics block the switch
(`modeBlocked` event, inline notice, lint markers remain in source). `force: true` overrides by keeping broken
regions as raw islands. Untouched documents never re-serialize (dirty tracking + block-preserving serializer).

## DOM contract (stable selectors for E2E and host styling)

| Element | Selector |
|---|---|
| Root | `.rst-editor[data-mode][data-preset][data-dir]` (also `data-container="narrow|medium|wide"`) |
| Toolbar | `.rst-toolbar[role=toolbar]`; buttons `button[data-command="<CommandId>"]`, `aria-pressed` for active state |
| Toolbar overflow | `button.rst-toolbar-more` → `.rst-menu[data-menu="overflow"]` |
| View options | `button[data-command="sourceOptions"]` → `.rst-menu[data-menu="source-options"]`; zoom and spacing buttons `button[data-view="zoom-out|zoom-reset|zoom-in|spacing-compact|spacing-normal|spacing-relaxed"]` |
| Text direction | `button[data-command="toggleDir"][data-dir][data-dir-override]` with an override of `auto`, `ltr` or `rtl` |
| Mermaid diagram | `[data-mermaid-state="loading|ready|error"]` |
| Mode switcher | `.rst-mode-switch button[data-mode="wysiwyg|source|split"]` (`aria-pressed`) |
| WYSIWYG surface | `.rst-wysiwyg .ProseMirror[contenteditable]` |
| Source surface | `.rst-source .cm-editor .cm-content` |
| Split | `.rst-split[data-collapsed="true|false"]`, tabs `button[data-split-tab="source|preview"]` |
| Preview | `.rst-preview .rst-content` (blocks carry `data-source-line`) |
| Preview code | `.rst-code-block` contains `.rst-code-header`, an optional `.rst-code-language` and `pre > code` |
| Copy code | `button.rst-code-copy[data-action="copy"]` in browser previews and visual code blocks |
| Status bar | `.rst-statusbar` items `[data-status="words|chars|mode|dir|zwnj|diagnostics"]` |
| Slash menu | `.rst-slash-menu[role=listbox]` items `[role=option][data-slash-id]` (`aria-selected`) |
| Bubble menu | `.rst-bubble-menu` buttons `button[data-command]` |
| Mode-blocked notice | `.rst-notice[data-kind="mode-blocked"]` with `button[data-action="force"]` |
| Image dialog | `.rst-dialog[data-dialog="image"]` (`input[name="src"]`, `input[name="alt"]`, `[data-action="upload|library|insert"]`, `input[data-action="file"]`) |
| Component dialog | `.rst-dialog[data-dialog="component"]` items `button.rst-component-option[data-component="<Name>"]` |
| Help dialog | `.rst-dialog[data-dialog="help"]` |
| Islands | `.rst-island[data-island="code|math|raw|frontmatter"]` containing a `.cm-editor` |
| Display preview | `.rst-island[data-collapsed] > .rst-island-preview` while the source editor is hidden |
| Inline math | `.rst-math-inline` |
| Component | `.rst-component[data-component="<Name>"]` |
| Callout | `.rst-callout[data-callout="<kind>"]` |
| Invisible char | `.rst-invisible[data-char="zwnj|zwj|lrm|rlm|nbsp|…"]` (both engines) |
| Table controls | `.rst-table-controls` |

## Workbench hooks (Playwright)

The workbench exposes `window.__raasta` once ready:

```ts
interface WorkbenchHooks {
  editor: EditorController;          // current instance (recreated on preset change)
  ready: Promise<void>;
  setFixture(id: string): void;      // loads fixture into the editor
  setOptions(o: Partial<EditorOptions>): void;   // recreate with merged options
  setWidth(px: number | "100%"): void;
  fixtures: Record<string, string>;
}
```

URL params configure initial state: `?preset=cms&mode=wysiwyg&fixture=<id>&width=360&locale=fa&theme=dark&chrome=minimal`.
