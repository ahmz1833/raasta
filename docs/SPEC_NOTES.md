# Architectural, UX & Execution Notes (Suggested, Non-Binding)

> **Note to Agent:** Everything here is a vetted baseline and checklist of known pitfalls—not a rigid mandate. Feel free to challenge, simplify, or replace any architectural choice if you find a cleaner, faster, or more maintainable design that achieves or exceeds the requirements.

---

## 1. UX Benchmark: Matching & Surpassing Typora / Obsidian

The editing feel should rival dedicated native Markdown editors, not feel like a clunky web form:

- **Instant Markdown Input Rules (WYSIWYG):** Typing `# `, `## `, `> `, `- `, `1. `, `- [ ] `, `---`, ```` ```lang ````, `$$`, or `**bold**` / `` `code` `` should transform smoothly in-place with predictable Backspace undo (pressing Backspace right after an auto-conversion reverts the trigger instead of deleting the whole block).
- **Effortless Table UX:** Tab/Shift+Tab cell traversal, Enter/Shift+Enter behavior, quick add/remove/reorder row & column controls, per-column alignment, and clean mixed RTL/LTR cell editing (a notorious weak spot in both Typora and Obsidian).
- **Seamless Rich Islands:** Clicking or moving the cursor into math blocks (`$$...$$`), inline math (`$...$`), code fences, or raw HTML/JSX reveals an embedded focused editor (e.g., lightweight CodeMirror 6 instance) with live KaTeX/syntax preview and clean arrow-key entry/exit so the cursor never gets trapped.
- **Keyboard-First & Discovery Controls:** Configurable Slash Command menu (`/`), Floating Bubble Menu on text selection, keyboard shortcut reference, and optional subtle block drag handles—all toggleable per use case.
- **Zero-Friction Mode Switching:** Switching between `wysiwyg`, `source`, and `split` should preserve approximate scroll/cursor position, block destructive switching when JSX/MDX syntax is broken (showing inline lint diagnostics in source mode), and avoid re-serializing untouched documents (dirty-mode tracking).

---

## 2. Suggested Dual-Engine Architecture + Canonical AST

A single engine rarely excels at both rich WYSIWYG and exact raw MDX source editing. A proven baseline:

- **Source / Split Engine:** CodeMirror 6 (framework-agnostic, Lezer parsers, native `EditorView.bidiIsolatedRanges`, strong lint/autocomplete).
- **WYSIWYG Engine:** Core ProseMirror (framework-agnostic, strict schema, custom `NodeView` support allowing embedded CM6 islands for code, math, and raw HTML/JSX).
- **Canonical AST Bridge:** `unified` (`remark-parse`, `remark-mdx`, `remark-gfm`, `remark-math`, `mdast-util-to-markdown`, `rehype` + KaTeX + allowlist sanitizer).
- **Unified Undo/Redo:** Keep engine-native history stacks and record explicit checkpoints across mode transitions.

### Suggested Monorepo Layout
- `packages/core` — Editor controller, config/preset resolver, AST bridge, Persian/BiDi utilities, command registry, adapter types (zero framework deps).
- `packages/engine-source` — CodeMirror 6 setup, MDX grammar, BiDi line/isolation plugins, linting, JSX prop autocomplete.
- `packages/engine-wysiwyg` — ProseMirror schema, Typora/Obsidian input rules, table controls, CM6 NodeView islands, slash/bubble menus, paste sanitizer.
- `packages/renderer` — Safe standalone MDX renderer (reused in Split Preview and host websites).
- `packages/ui` — Container-responsive shell, customizable toolbar + overflow menu, split pane, Web Component wrapper, CSS variables theme layer.
- `packages/react` (and optionally `packages/vue`) — Thin framework adapters (<200 LOC) with Portal support for host-native custom JSX previews.
- `apps/workbench` — Dedicated manual QA playground and Playwright E2E test host.

---

## 3. Deep Configurability, Presets & Container-Responsive Design

The library will be embedded in vastly different contexts (full-screen CMS article editor, Obsidian-like distraction-free note taker, narrow modal/comment box, read-heavy documentation editor). Design configuration as **composable layers: `preset` -> granular overrides -> custom extensions**.

### Suggested Configuration Surface
```ts
export type EditorPreset = "cms" | "obsidian" | "typora" | "compact" | "source-only";
export type EditorMode = "wysiwyg" | "source" | "split";
export type ToolbarVariant = "full" | "compact" | "floating" | "none";

export interface EditorChromeConfig {
  toolbar?: ToolbarVariant | ToolbarItemId[][];
  bubbleMenu?: boolean;
  slashMenu?: boolean;
  modeSwitcher?: boolean | EditorMode[];
  statusBar?: boolean | { wordCount?: boolean; mode?: boolean; dir?: boolean; zwnjIndicator?: boolean };
  blockHandles?: boolean;
}

export interface EditorFeatureConfig {
  modes?: EditorMode[];
  gfmTables?: boolean;
  math?: boolean;
  rawHtml?: boolean;
  customJsx?: boolean;
  codeBlocks?: boolean;
  zwnjShortcuts?: boolean;
  showInvisibles?: boolean;
  normalizePersianOnPaste?: boolean;
  scrollSync?: boolean;
}

export interface EditorLayoutConfig {
  minHeight?: string;
  maxHeight?: string;
  splitCollapseWidthPx?: number;
  toolbarOverflow?: "menu" | "wrap" | "scroll";
}
```

### Suggested Preset Defaults (All Fully Overridable)
- **`cms`**: `wysiwyg`/`source`/`split`, full toolbar with overflow menu, mode switcher, status bar, custom JSX + asset picker enabled.
- **`obsidian`**: `wysiwyg` (or `source`), no top toolbar (`toolbar: "none"`), bubble menu + slash menu + Markdown input rules active, minimal status bar, distraction-free typography.
- **`typora`**: `wysiwyg` primary with quick source toggle shortcut, chrome-less top bar, live seamless block/math/table editing, optional floating outline.
- **`compact`**: `wysiwyg` only, compact single-row toolbar, no status bar, no raw HTML/JSX by default, tuned for narrow containers/modals.

### Container-Responsive Engineering Rules
- Use **CSS Container Queries (`container-type: inline-size`)** on the editor root, not viewport `@media` queries—the editor may sit inside a 360px drawer on a desktop monitor.
- **Toolbar Overflow:** Automatically fold overflowing toolbar buttons into a clean "More" popover menu as container width shrinks (never clip or awkwardly stack 4 rows of icons).
- **Adaptive Split Pane:** When container width falls below `splitCollapseWidthPx` (e.g., 720px), gracefully switch Split mode to tabbed Source/Preview toggle without losing cursor or scroll state.
- **Isolated Theming:** Prefix all CSS classes and expose semantic CSS variables (`--mdxfa-bg`, `--mdxfa-surface`, `--mdxfa-fg`, `--mdxfa-accent`, `--mdxfa-font-sans`, `--mdxfa-font-mono`, `--mdxfa-radius`, `--mdxfa-content-max-width`) with zero reliance on host CSS frameworks.

---

## 4. Persian, RTL, BiDi & ZWNJ Pitfalls Checklist

Fix the exact bugs that frustrate Persian users in Obsidian, Typora, and web editors:

1. **Line Direction in Source Mode:** Standard browser `dir="auto"` breaks on Markdown lines starting with `#`, `-`, `1.`, `>`, or `**`. Determine line direction from the *first strong directional character* after ignoring Markdown block prefixes.
2. **Inline BiDi Isolation:** Isolate inline code (`` `...` ``), URLs, inline math (`$...$`), and JSX tags (`EditorView.bidiIsolatedRanges` in CM6; `<bdi dir="ltr">` in WYSIWYG and renderer) so parentheses, punctuation, and arrow keys do not invert mid-sentence.
3. **Explicit Block Direction:** Every text block (`paragraph`, `heading`, `blockquote`, `list_item`, `table_cell`) supports `dir: "auto" | "rtl" | "ltr"` (default `auto`, with a fast keyboard toggle). Code, math, and raw HTML/JSX blocks remain strictly `ltr`.
4. **ZWNJ (`U+200C`) Ergonomics:**
   - Consistent shortcuts (`Shift+Space` and `Ctrl+Shift+2`) across both engines without triggering page scroll.
   - Optional subtle visualization in "Show Invisibles" mode.
   - Verify CommonMark emphasis (`**bold**`, `*italic*`) adjacent to ZWNJ and Persian punctuation (`،`, `«»`, `؛`, `؟`)—patch or handle flanking delimiter edge cases cleanly.
5. **Context-Aware Paste Normalization:** Convert Arabic `ي`/`ك` to Persian `ی`/`ک` and strip Word/Telegram HTML bloat when enabled, while **never** modifying text inside code blocks, inline code, URLs, or JSX prop values.
6. **Accurate Split Scroll Sync:** Inject `data-source-line` from `mdast` positions into rendered preview nodes so split scrolling aligns accurately across tall tables, images, and math blocks.

---

## 5. MDX-Safe Security & Adapter Contracts

- **Security:** Reject arbitrary executable JS (`import`/`export`, arbitrary runtime expressions) in CMS content by default. Render registered JSX components from an explicit allowlist, keep unknown/raw HTML or JSX intact inside an editable CM6 island in WYSIWYG (never silently drop markup), and apply strict allowlist HTML sanitization in the renderer.
- **Decoupled Adapters:**
  - `AssetAdapter`: `upload(file, onProgress) -> Promise<AssetRef>`, optional `openPicker(opts) -> Promise<AssetRef[] | null>`, optional `resolvePreviewUrl(url)`.
  - `MdxComponentSpec`: `{ name, kind: "flow" | "text", hasChildren, propsSchema, renderPreview? }`.

---

## 6. Sub-Agent Parallelization Strategy (Suggested)

To maximize speed and code quality without merge conflicts, run a **contract-first** orchestration:

1. **Lead Agent (Phase 0 — Architecture & Contracts):**
   - Set up monorepo tooling, build/test pipelines, and lock the public TypeScript interfaces in `packages/core` (`EditorOptions`, `EditorPreset`, `AssetAdapter`, `MdxComponentSpec`, controller API, AST bridge contracts).
2. **Parallel Sub-Agent Tracks (After Contracts Are Locked):**
   - **Sub-Agent A (AST & Persian Core):** `mdast` <-> ProseMirror parser/serializer, dirty-mode round-trip logic, BiDi/ZWNJ/paste-normalization utilities, XSS sanitizer, and the golden round-trip test suite.
   - **Sub-Agent B (Source Engine):** `@mdx-fa/engine-source` on CodeMirror 6—MDX grammar, BiDi line direction & inline isolation plugins, syntax lint guard, JSX prop autocomplete, ZWNJ invisibles.
   - **Sub-Agent C (WYSIWYG Engine):** `@mdx-fa/engine-wysiwyg` on ProseMirror—schema, Typora/Obsidian input rules, fluid table editing, CM6 islands (code/math/raw HTML-JSX), custom JSX component NodeViews, slash & bubble menus.
   - **Sub-Agent D (Renderer, Adaptive UI & Wrappers):** `@mdx-fa/renderer` (with `data-source-line` scroll sync), `@mdx-fa/ui` (presets, container-responsive toolbar overflow, adaptive split pane, CSS variable theming, Web Component), and thin `@mdx-fa/react` wrapper.
   - **Sub-Agent E (QA Workbench & Adversarial E2E):** `apps/workbench` + Playwright E2E suite actively trying to break BiDi cursor movement, ZWNJ boundaries, Typora input rules, narrow container layouts, preset switching, broken JSX guards, and XSS vectors.
3. **Lead Agent (Integration & Hardening):**
   - Wire all packages, resolve any contract edge cases, run full unit + golden round-trip + Playwright E2E suites, and verify clean package builds (`exports`, `.d.ts`, tree-shaking).

---

## 7. Automated + Human QA Workbench (`apps/workbench`)

Design `apps/workbench` so both Playwright and a human reviewer can thoroughly stress-test every capability:

- **Preset & Feature Matrix Switcher:** Live toggle between `cms`, `obsidian`, `typora`, `compact`, and custom granular flags (toolbar variant, bubble/slash menus, math/tables/JSX toggles).
- **Container Width Simulator:** One-click resize frames (`360px`, `540px`, `768px`, `1200px`, `100%`) plus drag-to-resize handle to verify Container Queries, toolbar overflow, and split-pane collapse live.
- **Golden Persian/MDX Torture-Test Fixtures:** One-click documents covering heavy KaTeX/scientific content, mixed RTL/LTR tables, ZWNJ + emphasis edge cases, nested custom JSX components, raw HTML, and intentionally broken JSX.
- **Live Inspector Drawer:** Real-time serialized MDX output, `mdast` JSON tree, diff against initial input (to spot round-trip drift immediately), and selection/keyboard event inspector.
- **Mock Asset Adapter Controls:** Configurable upload latency, progress simulation, forced failure toggle, and mock media picker modal.
- **Theme & Locale Controls:** Switch `fa`/`en` UI locale, light/dark/custom CSS-variable palettes, and Show Invisibles (ZWNJ) toggle.