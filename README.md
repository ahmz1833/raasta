# Raasta (راستا)

**Every direction, perfectly aligned.**

A framework-agnostic, Persian-first Markdown & MDX editor built for right-to-left (RTL) and bidirectional (BiDi) writing — with Typora/Obsidian-class WYSIWYG ergonomics, CodeMirror 6 source control, safe allowlisted MDX components, live KaTeX math and Mermaid diagrams, and zero runtime `eval`.

[![CI](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml)
[![Deploy Site & Lab](https://github.com/ahmz1833/raasta/actions/workflows/pages.yml/badge.svg)](https://github.com/ahmz1833/raasta/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**[Live Demo](https://ahmz1833.github.io/raasta/)** · **[Interactive Lab](https://ahmz1833.github.io/raasta/lab/)** · **[QA Workbench](https://ahmz1833.github.io/raasta/workbench/)**

---

## Key Capabilities

- **Three editing modes, one canonical AST** — Switch seamlessly between `wysiwyg` (ProseMirror), `source` (CodeMirror 6), and `split` (source + live preview with scroll sync). Block-level lossless round-tripping preserves untouched blocks byte-for-byte so Git diffs stay clean.
- **Typora & Obsidian-class ergonomics** — Live Markdown input rules (`# `, `> `, `- [ ] `, `**bold**`, `` ``` ``) with instant Backspace undo, slash command menu (`/`), selection bubble menu, floating heading outline, block handles, and smart pairs (including Persian guillemets `«»`).
- **Persian & BiDi first** —
  - Automatic per-block / per-line direction resolution using a **>50% RTL majority heuristic** that ignores Markdown prefixes and LTR islands.
  - **Tri-state direction override** (`auto` → `rtl` → `ltr`) via `Ctrl+Shift+D`, persisted cleanly using Unicode `RLM` / `LRM` marks in source.
  - LTR island isolation for inline code, URLs, identifiers, and math so parentheses and punctuation never jump across runs.
  - First-class **ZWNJ (نیم‌فاصله)** shortcut (`Shift+Space`), subtle invisible-character visualization (`showInvisibles`), and AST-aware Persian paste normalization (`ي`/`ك` → `ی`/`ک`, optional digit conversion) that **never mutates code spans, fenced blocks, math, URLs, or JSX props**.
- **Mermaid diagrams & KaTeX math** — Fenced `` ```mermaid `` blocks render lazily into sanitized SVGs in both WYSIWYG and preview. Inline (`$...$`) and display (`$$...$$`) math render live with KaTeX using bundled local fonts (zero external CDN requests).
- **Rich Markdown & safe MDX** — Obsidian-style callouts (`> [!note]`, foldable `+`/`-`), GFM tables with column alignment, task lists, YAML frontmatter, and **allowlisted MDX components** with auto-generated props forms. HTML is sanitized via `hast-util-sanitize`; `import`/`export` and `{expressions}` are never `eval`ed at runtime.
- **Plain `.md` or `.mdx` with one option** — Set `format: "md"` for plain CommonMark + GFM documents where `{braces}` and `<` remain ordinary text with zero MDX syntax errors.
- **Container-responsive & themeable** — Powered by CSS Container Queries (`@container rst-editor`), toolbar overflow menus, collapsible Split tabs below `720px`, and `--rst-*` custom properties inside `@layer raasta`.
- **Strict-CSP & VS Code Webview ready** — Uses constructable `adoptedStyleSheets` (or a `styleNonce` fallback), CSSOM style hydration, configurable `katexFontsUrl`, `onOpenLink`, and a built-in `VSCODE_THEME` variable bridge.

---

## Installation

```bash
# Core editor + <raasta-editor> Web Component (zero framework dependencies)
pnpm add @raasta/editor

# Optional React wrapper (<RaastaEditor>, useRaastaEditor, reactComponent)
pnpm add @raasta/react

# Optional standalone SSR & DOM renderer (renderToHtml, renderToDom, createPreview)
pnpm add @raasta/renderer
```

*(Works with `npm install`, `yarn add`, or `pnpm add`. Requires Node.js `>=20`.)*

---

## Quick Start

### Vanilla JavaScript / TypeScript

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor")!, {
  preset: "cms",
  format: "mdx", // or "md" for plain Markdown
  locale: "fa",
  dir: "rtl",
  mode: "wysiwyg",
  value: "# سلام دنیا\n\nمتن **فارسی** همراه با `createEditor()` و فرمول $E = mc^2$.",
  onChange(value) {
    console.log("Updated source:", value);
  },
});

// Switch modes or update any option dynamically at runtime
editor.setMode("split");
editor.updateOptions({
  theme: "dark",
  features: { showInvisibles: true, mermaid: true },
});
```

### Web Component (`<raasta-editor>`)

Form-associated custom element that works in plain HTML, Rails, Django, Laravel, Astro, or any framework:

```html
<script type="module">
  import "@raasta/editor/element";
</script>

<form method="post" action="/articles">
  <raasta-editor
    name="body"
    preset="cms"
    format="mdx"
    locale="fa"
    dir="rtl"
    mode="wysiwyg"
  ># مقالهٔ تازه</raasta-editor>

  <button type="submit">Publish</button>
</form>
```

### React (`@raasta/react`)

```tsx
import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [content, setContent] = useState("# یادداشت جدید\n\nمتن **فارسی** با `React`.");

  return (
    <RaastaEditor
      preset="cms"
      locale="fa"
      theme="auto"
      value={content}
      onChange={setContent}
    />
  );
}
```

You can also wrap React components as allowlisted MDX components with `reactComponent(MyComponent, { kind: "flow", hasChildren: true, props: { ... } })`, or mount imperatively via `useRaastaEditor(options)`.

### Standalone SSR & DOM Renderer (`@raasta/renderer`)

Render Markdown/MDX safely on the server (`renderToHtml`, no DOM required) or hydrate interactive components and previews in the browser (`renderToDom`, `createPreview`):

```ts
import { renderToHtml, renderToDom, rendererCss } from "@raasta/renderer";

// Server-side HTML string (sanitized hast + KaTeX + BiDi dir attributes)
const html = renderToHtml("# سلام\n\nفرمول $a^2 + b^2 = c^2$ در متن فارسی.", {
  locale: "fa",
  dir: "rtl",
  format: "mdx",
});

// Client-side DocumentFragment (mounts allowlisted components + resolves async URLs)
const fragment = renderToDom(source, {
  locale: "fa",
  components: [MyCalloutSpec],
});
document.getElementById("article")!.replaceChildren(fragment);
```

---

## Presets, Configuration & Source View Toggles

Start with one of five built-in presets and override any `features`, `chrome`, or `layout` option:

| Preset | Default Mode | Modes | Chrome & Best For |
| --- | --- | --- | --- |
| `cms` | `wysiwyg` | `wysiwyg`, `source`, `split` | Full toolbar, mode switcher, status bar — articles & CMS forms |
| `obsidian` | `wysiwyg` | `wysiwyg`, `source` | No toolbar; slash menu, bubble menu, block handles — distraction-free notes |
| `typora` | `wysiwyg` | `wysiwyg`, `source` | Chrome-less writing surface with a floating heading outline |
| `compact` | `wysiwyg` | `wysiwyg` | Single-row compact toolbar, plain Markdown — comments, modals & drawers |
| `source-only` | `source` | `source`, `split` | Compact toolbar with CodeMirror 6 + live preview |

### Key `features` Flags

```ts
createEditor(el, {
  preset: "cms",
  format: "mdx", // "mdx" | "md"
  features: {
    // Rich syntax & diagrams
    math: true,
    mermaid: true, // Render ```mermaid blocks live in WYSIWYG and preview
    gfmTables: true,
    callouts: true,
    rawHtml: true,
    customJsx: true,

    // Persian & BiDi ergonomics
    zwnjShortcuts: true, // Shift+Space inserts ZWNJ
    showInvisibles: false, // Highlight ZWNJ, ZWJ, LRM, RLM, NBSP
    normalizePersianOnPaste: true, // Arabic ي/ك -> Persian ی/ک outside code/math/URLs
    pasteDigits: "keep", // "keep" | "persian" | "latin"

    // Source-mode (CodeMirror 6) view toggles
    sourceLineNumbers: true, // Line number gutter
    sourceActiveLine: true, // Highlight active line
    sourceWordWrap: true, // Soft wrap long lines
    sourceMonospace: false, // Use monospace font instead of prose font in source view
  },
});
```

---

## Styling & CSS `@layer raasta`

All Raasta stylesheets (`@raasta/editor`, `@raasta/renderer`, `@raasta/source`, `@raasta/wysiwyg`) are wrapped in **`@layer raasta`**.

> **Important (CSS Cascade Level 5):** Unlayered host CSS resets (such as `h1, h2, p, ul, ol { margin: 0; padding: 0; list-style: none; }` or an unlayered Tailwind preflight) will **override** layered rules inside `@layer raasta`, stripping margins and list bullets from `.rst-wysiwyg` and `.rst-content`.

To guarantee Raasta's editor and content typography always win over your base resets while keeping your custom theme overrides easy to write without `!important`, declare your reset layer **before** `raasta`:

```css
/* Declare layer order at the top of your main stylesheet */
@layer reset, raasta;

@layer reset {
  h1, h2, h3, p, ul, ol {
    margin: 0;
  }
  ul, ol {
    padding: 0;
    list-style: none;
  }
}

/* Unlayered theme overrides cleanly customize Raasta tokens */
.rst-editor {
  --rst-accent: #0b7285;
  --rst-radius: 10px;
  --rst-font-sans: "Vazirmatn", system-ui, sans-serif;
  --rst-font-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

If you prefer bundling CSS statically instead of runtime injection, pass `injectStyles: false` and import `@raasta/editor/style.css`.

---

## VS Code Webview & Strict CSP Integration

Raasta runs cleanly under strict Content Security Policies (no `'unsafe-inline'` styles, no `'unsafe-eval'`, no third-party font CDNs):

```ts
import {
  createEditor,
  applyTheme,
  themeFromCssVariables,
  VSCODE_THEME,
} from "@raasta/editor";

const editor = createEditor(document.getElementById("root")!, {
  preset: "cms",
  format: "md",
  theme: document.body.classList.contains("vscode-dark") ? "dark" : "light",
  // Honored for <style> fallbacks and Mermaid SVG <style> tags under strict CSP
  styleNonce: window.__CSP_NONCE__,
  // Point KaTeX woff2 fonts to your webview URI (or omit to use bundled inline fonts)
  katexFontsUrl: window.__KATEX_FONTS_URI__,
  // Delegate external link clicks to the VS Code extension host
  onOpenLink(href) {
    vscode.postMessage({ type: "openExternal", href });
  },
  onChange(value, ctrl) {
    vscode.postMessage({ type: "edit", value, dirty: ctrl.isDirty() });
  },
});

// Map VS Code's --vscode-* theme tokens onto Raasta's --rst-* variables via CSSOM
applyTheme(editor.root, themeFromCssVariables(VSCODE_THEME));

// Respond to host theme changes or external edits without remounting
window.addEventListener("message", (event) => {
  if (event.data.type === "theme") {
    editor.updateOptions({ theme: event.data.kind === "dark" ? "dark" : "light" });
  } else if (event.data.type === "externalEdit") {
    editor.setValue(event.data.text, { markClean: true });
  }
});
```

---

## Monorepo Packages

| Package | Description |
| --- | --- |
| [`@raasta/core`](./packages/core) | Canonical mdast/MDX pipeline, types, presets, BiDi & RTL majority helpers, ZWNJ/Persian normalization, i18n (`fa`/`en`), and component registry (zero DOM dependencies). |
| [`@raasta/renderer`](./packages/renderer) | Safe SSR (`renderToHtml`) and DOM (`renderToDom`, `createPreview`) renderer with `hast-util-sanitize`, KaTeX math, callouts, allowlisted MDX components, and lazy sanitized Mermaid rendering. |
| [`@raasta/source`](./packages/source) | CodeMirror 6 Markdown/MDX source engine with per-line BiDi direction, RLM/LRM toggling, invisible character markers, smart pairs, AST-aware paste normalization, and view toggles. |
| [`@raasta/wysiwyg`](./packages/wysiwyg) | ProseMirror WYSIWYG engine with lossless block-level round-tripping, live input rules, KaTeX & Mermaid NodeViews, table controls, slash/bubble menus, and component props forms. |
| [`@raasta/editor`](./packages/editor) | Framework-agnostic `createEditor` controller, container-responsive toolbar/split/outline/status-bar shell, theming helpers, and `<raasta-editor>` Web Component. |
| [`@raasta/react`](./packages/react) | Thin React wrapper exporting `<RaastaEditor>`, `useRaastaEditor`, and `reactComponent`. |

Workspace apps:
- [`apps/site`](./apps/site) — Public bilingual landing page and interactive **Lab** playground.
- [`apps/workbench`](./apps/workbench) — Internal QA workbench (Vanilla, React, Web Component, and strict-CSP VS Code webview harnesses).
- [`fixtures`](./fixtures) — Shared `.mdx` and `.md` test & showcase documents.

---

## Development & Testing

```bash
# Install all workspace dependencies
pnpm install

# Start the QA Workbench dev server
pnpm dev

# Start the public site + Lab dev server
pnpm site:dev

# Type-check all packages
pnpm typecheck

# Build all publishable packages
pnpm build

# Run unit & golden fixture tests (Vitest)
pnpm test

# Run browser E2E tests (Playwright — Chromium & Firefox)
pnpm e2e

# Build the public site
pnpm site:build
```

For engineering contracts, contribution guidelines, and security disclosures, see [docs/CONTRACTS.md](./docs/CONTRACTS.md), [CONTRIBUTING.md](./CONTRIBUTING.md), and [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
