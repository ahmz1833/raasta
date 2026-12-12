# Raasta

Raasta is a framework-agnostic Markdown and MDX editor for Persian, English, and mixed-direction documents. It pairs a ProseMirror visual editor with CodeMirror source editing and a live preview.

[![CI](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml)
[![Deploy Site & Lab](https://github.com/ahmz1833/raasta/actions/workflows/pages.yml/badge.svg)](https://github.com/ahmz1833/raasta/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**[Live Demo](https://ahmz1833.github.io/raasta/)** · **[Interactive Lab](https://ahmz1833.github.io/raasta/lab/)** · **[QA Workbench](https://ahmz1833.github.io/raasta/workbench/)**

---

## Run locally

The packages are available in this workspace. The first public npm release is pending.
Use Node.js 22.18+, 24.11+, or 26+ with the pnpm version pinned in `package.json`.

```bash
git clone https://github.com/ahmz1833/raasta.git
cd raasta
pnpm install --frozen-lockfile
pnpm dev
```

The [workbench](http://localhost:5173/) includes mixed-direction fixtures, an AST inspector, a source diff, resizable containers and mock asset adapters. Run `pnpm site:dev` for the public site and Lab.

To try the packages in a separate app before publication, build and pack the workspace. Install the local tarballs together so the package manager can resolve their internal version references.

```bash
pnpm build
mkdir -p /tmp/raasta-packages
pnpm -r --filter './packages/*' pack --pack-destination /tmp/raasta-packages
```

In an ESM app using a bundler, set the math parser's KaTeX override **before the first install**. The workspace override does not travel with tarballs. Without it, `micromark-extension-math` currently installs an older KaTeX version flagged by npm audit.

```bash
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install /tmp/raasta-packages/*.tgz
npm ls katex
```

Omit the React tarball for a framework-free installation. The editor automatically injects styles and uses the local KaTeX fonts by default.

## Editing behavior

- Switch between `wysiwyg`, `source` and `split`. The editor keeps untouched blocks byte-for-byte. When invalid source blocks a visual switch, `editor.setMode("wysiwyg")` returns `{ ok: false, diagnostics, mode }` and leaves the source available for repair.
- In visual mode, type Markdown prefixes, use `/` to insert a block, or select text to reveal formatting commands. Click task checkboxes to update their Markdown. Tables support keyboard navigation.
- Automatic direction uses the majority of prose letters per source line or visual block. Ties follow the first letter. The count includes link labels and excludes punctuation, Markdown prefixes, URLs, inline code and math.
- **Ctrl+Shift+D** (Cmd+Shift+D on macOS) or the text direction button first forces the opposite of the natural direction, then forces the natural direction, then restores automatic detection. The editor stores one LRM (U+200E) or RLM (U+200F) after any Markdown block prefix. Returning to automatic removes the mark. Use `editor.exec("toggleDir", { dir: "auto" })` to clear an override directly.
- **Shift+Space** inserts a zero-width non-joiner (U+200C). Paste normalization converts Arabic kaf and yeh in prose while protecting URLs, code, math and JSX props.
- Mermaid fences render lazily in the visual editor and browser preview. Invalid diagrams keep their editable source. Server rendering leaves the fence as code. Math uses KaTeX.
- Set `format: "md"` for plain Markdown. In MDX, the host registers components and their permitted props. The editor sanitizes HTML and never runs JavaScript from the document.

## Quick Start

### TypeScript

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor")!, {
  preset: "cms",
  format: "mdx", // or "md" for plain Markdown
  locale: "fa",
  dir: "rtl",
  mode: "wysiwyg",
  value: "# Article\n\nTry **bold**, `createEditor()` and $E = mc^2$.",
  onChange(value) {
    console.log(value);
  },
});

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
  >
    <textarea># New article</textarea>
  </raasta-editor>

  <button type="submit">Publish</button>
</form>
```

### React (`@raasta/react`)

```tsx
import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [content, setContent] = useState("# New article");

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
import { renderToHtml, renderToDom } from "@raasta/renderer";

// Server-side HTML string (sanitized hast + KaTeX + BiDi dir attributes)
const source = "# Geometry\n\n$a^2 + b^2 = c^2$";
const html = renderToHtml(source, {
  locale: "fa",
  dir: "rtl",
  format: "mdx",
});

// Client-side DocumentFragment (mounts allowlisted components + resolves async URLs)
const fragment = renderToDom(source, {
  locale: "fa",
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
| `compact` | `wysiwyg` | `wysiwyg` | Single-row compact toolbar, reduced feature set — comments, modals & drawers |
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
    normalizePersianOnPaste: true,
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

Use the **Source view options** toolbar menu in source and split modes, or call `editor.exec` with `toggleLineNumbers`, `toggleActiveLine`, `toggleWordWrap` or `toggleMonospace`. These preferences survive mode switches without changing the document. Use `editor.updateOptions({ features: { sourceWordWrap: false } })` to set a specific value.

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
  // Point KaTeX woff2 fonts to your webview URI (or omit to use bundled local fonts)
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

# Run browser tests
pnpm exec playwright install chromium firefox
pnpm e2e
pnpm --filter @raasta/site e2e

# Build the public site
pnpm site:build
```

For engineering contracts, contribution guidelines, and security disclosures, see [docs/CONTRACTS.md](./docs/CONTRACTS.md), [CONTRIBUTING.md](./CONTRIBUTING.md), and [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
