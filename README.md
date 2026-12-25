# Raasta

[![CI](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmz1833/raasta/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@raasta/editor)](https://www.npmjs.com/package/@raasta/editor)
[![GitHub release](https://img.shields.io/github/v/release/ahmz1833/raasta)](https://github.com/ahmz1833/raasta/releases/latest)
[![GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue)](./LICENSE)

**Raasta is a framework-independent Markdown and MDX editor for English, Persian and multilingual documents.** Embed it in a CMS form, a documentation portal or a writing app. Your application owns the text, storage and component registry.

[Quick start](#quick-start) · [Documentation](https://raastaeditor.ir/docs/) · [Try the Lab](https://raastaeditor.ir/lab/) · [Notes](./apps/notes/README.md) · [VS Code extension](https://marketplace.visualstudio.com/items?itemName=ahmz1833.raasta) · [Open the QA Workbench](https://raastaeditor.ir/workbench/) · [Download a release](https://github.com/ahmz1833/raasta/releases/latest) · [Changelog](./CHANGELOG.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/split-dark.png">
  <img src="./docs/images/split-light.png" alt="Raasta in split mode with Markdown source on the left and a live preview of Persian text, inline math, TypeScript and a callout on the right.">
</picture>

## What you can build

- **A visual editor** with ProseMirror, Markdown shortcuts, slash commands, a floating selection menu, keyboard table controls and clickable task lists.
- **A source editor** with CodeMirror, syntax diagnostics, smart pairs, per-line direction and controls for wrapping, active-line highlighting, line numbers and monospace text.
- **A split workspace** with scroll synchronization. Select or double-click preview text to reveal the corresponding source line. In a narrow container, the panes become tabs.
- **A read-only view** with server or browser rendering, GFM, sanitized HTML, KaTeX, callouts and registered MDX components. Mermaid diagrams render in the browser. Server output keeps the code fence readable.

Raasta preserves untouched blocks when you edit visually. An edited block can be reserialized. If invalid source prevents a visual switch, the controller returns diagnostics and keeps the original source open.

## Write in Raasta Notes

[Raasta Notes](./apps/notes/README.md) is a local-first Markdown app built with the Raasta editor. Keep notes in your browser or edit a local folder in a supported browser. You can also host the app with Docker.

## Use it in VS Code

The [Raasta extension](https://marketplace.visualstudio.com/items?itemName=ahmz1833.raasta) opens your `.md` and `.mdx` files in this editor. Install it from the Marketplace or run `code --install-extension ahmz1833.raasta`. The [extension guide](https://raastaeditor.ir/docs/guide/vscode) covers its settings and how to keep the text editor as the default.

## Quick start

Install [`@raasta/editor`](https://www.npmjs.com/package/@raasta/editor) in an app with an ES module bundler such as Vite. The first command aligns the math parser with Raasta’s KaTeX version. Check any existing override before changing it.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/editor
```

For React 18+ use `npm install @raasta/react`. For read-only pages use `npm install @raasta/renderer`. Each package pulls in its own Raasta dependencies. The [installation guide](./docs/INSTALL.md) covers pnpm, upgrades, KaTeX and verified GitHub archives.

Add a container to your page.

```html
<div id="editor"></div>
```

Mount the editor in your client entry point.

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor")!, {
  preset: "cms",
  locale: "en",
  contentLanguage: "en-GB",
  mode: "split",
  format: "mdx",
  value: "# Getting started\n\n- [ ] Write a **draft**\n- [ ] Review it",
  layout: { height: "32rem", lineNumberPosition: "auto" },
});
```

To switch modes, call `const result = editor.setMode("wysiwyg")` and check `result.ok`. Use `onChange(value, editor)` to synchronize a draft, `editor.getValue()` to read the source and `editor.markClean()` after a successful save. For a new document, call `editor.setValue(text, { markClean: true })`. Call `editor.destroy()` when the host unmounts.

[Integration guides](https://raastaeditor.ir/docs/integrate/javascript) · [All options](https://raastaeditor.ir/docs/config/options) · [API reference](https://raastaeditor.ir/docs/api/editor)

## Languages and direction

Raasta starts with an English, left-to-right interface. Line numbers begin on the left for empty or neutral documents and automatically move to the right for RTL prose. Set `locale: "fa"` for the Persian interface. Set `contentLanguage` to a BCP 47 tag such as `"en-US"`, `"ar"` or `"ja"` for document language, spellchecking and the fallback direction. It defaults to the interface locale. `dir` overrides the fallback for neutral text. `uiDir` controls the toolbar independently.

- A line or visual block uses RTL when **more than 30%** of its prose letters are RTL. Exactly 30% stays LTR. Link labels count. Markdown markers, digits, punctuation, code, math and URL destinations do not.
- **Ctrl+Shift+D** (Cmd+Shift+D on macOS) cycles through the opposite direction, the natural direction forced explicitly, then Auto. The icon follows the caret. A forced direction writes one LRM or RLM after the Markdown prefix. Auto removes that mark.
- **Shift+Space** inserts a zero-width non-joiner. `features.showInvisibles` reveals invisible characters. Persian paste normalization defaults to on for Persian documents and protects code, URLs, math and JSX props.
- Automatic line numbers use the document's prose as a whole. Select **Left**, **Right** or **Auto** in View options, or change the layout at runtime. With Auto, `--rst-line-number-direction: rtl` places numbers on the right and `ltr` on the left. Explicit layout settings take precedence.
- Browser extensions that fix right-to-left pages, such as Auto RTL/LTR Switcher, also try to set the direction of text in the editor. Raasta keeps its own direction for each block, but some extensions can still interfere. If text or the caret looks wrong, turn the extension off for that site.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/images/persian-half-space.png">
  <img src="./docs/images/persian-half-space.gif" width="680" alt="Typing a Persian word with Shift+Space. An amber mark shows the half-space and the ZWNJ indicator lights up in the status bar.">
</picture>

### Caret in mixed-direction text

Where Persian meets English, one spot on screen can be two places in the text. The caret stops at both, in visual and source editing. Its small arrow sits on the side where typed text appears and points the way that text grows.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/images/mixed-text-caret.png">
  <img src="./docs/images/mixed-text-caret.gif" width="680" alt="The caret moves left through a Persian sentence containing the word React. It stops twice at each side of the word, and its arrow changes side and direction.">
</picture>

- **Left/Right** move the way they point. Holding one never bounces between paragraphs of different directions. Press it again to go back.
- **Home/End** (Cmd+Left/Right on macOS) and a click in the margin go to the paragraph's own edge, even when the line starts or ends in the other direction.
- **Shift** with these keys selects through the same stops. **Ctrl+Left/Right** (Option on macOS) move by word.

### Source view settings

```ts
editor.updateOptions({
  layout: { lineNumberPosition: "left" },
  features: {
    sourceLineNumbers: true,
    sourceMonospace: true,
    sourceWordWrap: true,
    sourceActiveLine: true,
  },
});
```

These four source settings default to `true`. Changing them preserves the document, selection and undo history.

## Code and selection shortcuts

Select text and press a backtick to make it inline code. Type an opening parenthesis, bracket, brace or quotation mark to surround the selection and keep it selected. This works in visual and source editing, including Select All. Set `features.smartPairs` to `false` to disable these shortcuts.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./docs/images/inline-code.png">
  <img src="./docs/images/inline-code.gif" width="680" alt="Selecting npm install @raasta/editor in visual mode, pressing a backtick and switching to source mode to see the Markdown delimiters.">
</picture>

### Code blocks and previews

Label a fenced block with its language, for example `python`, `py`, `bash` or `sh`. The visual editor, source view and preview share the same [language registry](./packages/core/src/code.ts). Highlighting runs locally and preserves the original code. Unlabeled blocks and unknown languages stay plain. To keep rendering responsive, preview and HTML output also leave blocks over 100,000 UTF-16 code units unhighlighted.

Fenced code stays left-aligned inside RTL lists and callouts. The visual editor and live preview show the language and an icon-only copy button. Copy uses the browser clipboard and keeps indentation and blank lines. Static HTML includes the language label.

In visual mode, click a formula, Mermaid diagram or HTML block to edit its source. You can also move into it with the arrow keys. Press **Escape** or move focus away to return to the preview. Select a component or edit its children to reveal **Properties**. Ordinary code and front matter stay directly editable. Mode switches and collapsible preview callouts respect the system’s reduced-motion setting.

The syntax palette follows the active CSS `color-scheme`. Override `--rst-syntax-keyword`, `--rst-syntax-string`, `--rst-syntax-comment`, `--rst-syntax-number`, `--rst-syntax-function`, `--rst-syntax-type` or `--rst-syntax-property` to match your theme.

## Presets and embedding

| Preset        | Available modes       | Starting layout                      |
| ------------- | --------------------- | ------------------------------------ |
| `cms`         | Visual, source, split | Full toolbar and status bar          |
| `obsidian`    | Visual, source        | Block handles and floating controls  |
| `typora`      | Visual, source        | Heading outline and minimal chrome   |
| `compact`     | Visual                | Small toolbar for forms and comments |
| `source-only` | Source, split         | CodeMirror and a compact toolbar     |

Override `features`, `chrome` and `layout` per instance. The toolbar and split panes adapt to the editor's container. Theme the `.rst-editor` root with `--rst-` CSS variables. Place host resets before `@layer raasta`. The editor injects styles by default and ships local KaTeX fonts.

![The compact preset with an English checklist beside the CMS preset with a Persian toolbar and a table whose first column is on the right.](./docs/images/editor-presets.png)

To justify prose in visual editing and split preview, enable `features.justifyParagraphs` when creating the editor or change it at runtime. The setting defaults to `false`. It keeps the last line at the paragraph’s starting edge and preserves table alignment, headings, source text and stored Markdown.

```ts
editor.updateOptions({ features: { justifyParagraphs: true } });
```

For standalone rendering, pass `{ justifyParagraphs: true }` to `createPreview` or `renderToHtml` and include the renderer stylesheet.

Table columns follow the first row with prose, usually the header. An RTL table starts with its first column on the right, while each cell retains its own text direction. In a live preview, wide tables support native horizontal scrolling and show a draggable, keyboard-accessible control on systems with overlay scrollbars.

Use `assets.upload`, `assets.openPicker` and `assets.resolvePreviewUrl` to connect your storage. The [Workbench](./apps/workbench) demonstrates asynchronous uploads and file selection.

## MDX and security

Use `format: "md"` for plain Markdown. In MDX, register trusted component names, permitted props and rendering functions through `components`. Documents cannot execute JavaScript. Imports and arbitrary expressions are disabled by default. Treat host renderers, adapters and sanitizer extensions as trusted application code. Validate uploads and link destinations at the host boundary. See the [security policy](./SECURITY.md).

## Run locally

Use Node.js 22.18+, 24.11+ or 26+ and the pnpm version pinned in [package.json](./package.json).

```sh
git clone https://github.com/ahmz1833/raasta.git
cd raasta
pnpm install --frozen-lockfile
pnpm dev
```

The [local Workbench](http://localhost:5173/) includes [fixtures](./fixtures), a resizable container, an AST inspector, a source diff and mock adapters. Run `pnpm site:dev` for the bilingual site and Lab.

```sh
pnpm typecheck
pnpm test
pnpm release:test
pnpm build
pnpm exec playwright install chromium firefox
pnpm e2e
pnpm --filter @raasta/site e2e
```

## Packages

| Package                                   | Responsibility                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| [`@raasta/core`](./packages/core)         | Parsing, serialization, direction, configuration and component contracts |
| [`@raasta/renderer`](./packages/renderer) | HTML, DOM and live preview rendering                                     |
| [`@raasta/source`](./packages/source)     | CodeMirror source editing                                                |
| [`@raasta/wysiwyg`](./packages/wysiwyg)   | ProseMirror editing and Markdown conversion                              |
| [`@raasta/editor`](./packages/editor)     | Controller, responsive UI and form-associated custom element             |
| [`@raasta/react`](./packages/react)       | Optional React bindings                                                  |

The [VS Code extension](./apps/vscode) is built on these packages and has its own version and [changelog](./apps/vscode/CHANGELOG.md).

## Contributing and releases

Read the [contribution guide](./CONTRIBUTING.md) and [engineering contracts](./docs/CONTRACTS.md). Use Conventional Commit titles so the release planner can distinguish fixes, features and breaking changes. Maintainers can preview with `pnpm release:plan` and publish the same six archives to GitHub Releases and npm from main with `pnpm release`. [Release procedure and recovery](./docs/RELEASING.md).

## License

Raasta is distributed under the [GNU General Public License v3.0 only](./LICENSE) (`GPL-3.0-only`). [NOTICE](./NOTICE) preserves earlier copyright and third-party font notices.
