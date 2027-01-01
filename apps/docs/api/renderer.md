# Renderer

From `@raasta/renderer`. See [Rendering without an editor](/integrate/renderer) for examples. The input is a source string or an mdast tree.

| Function                                  | Description                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `renderToHtml(input, options?)`           | An HTML string. Needs no browser                                                      |
| `renderToDom(input, options?, document?)` | A `DocumentFragment` with diagrams and components                                     |
| `toHast(input, options?, handleComponent?)` | The sanitized [hast](https://github.com/syntax-tree/hast) tree                        |
| `createPreview(element, options?)`        | A preview you can update                                                              |
| `renderDiffToHtml(input, options?)`       | [Changes between two documents](#changes) as an HTML string                           |
| `createDiff(element, options?)`           | A view of the changes, with a toolbar                                                 |
| `renderedHeadings(dom)`                   | H1 through H6 in document order                                                       |
| `scrollToAnchor(view, href)`              | Scroll to a matching ID or heading                                                    |
| `findHeading(headings, href, text)`       | Match a fragment using the text of each heading                                       |
| `bindPreviewLinks(view, open)`            | Follow fragments locally and send other links to the host. Returns a cleanup function |

The optional `handleComponent(element, spec, props)` runs after sanitization for registered components, children first. Return `true` to retain the children for a custom output format or `false` to use normal HTML rendering.

`calloutAppearance(kind)` returns the color variant name and SVG icon for a callout so other output formats can reuse them.

## Options

| Option              | Default           | Description                                                                                          |
| ------------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| `format`            | `"mdx"`           | `"md"` or `"mdx"`                                                                                    |
| `components`        | none              | [MDX components](/integrate/components)                                                              |
| `locale`            | `"en"`            | Language of built-in text, such as callout titles                                                    |
| `contentLanguage`   | same as `locale`  | Language of the document                                                                             |
| `dir`               | from the language | Direction of blocks without letters                                                                  |
| `math`              | `true`            | Draw formulas                                                                                        |
| `mermaid`           | `true`            | Draw diagrams, in the browser                                                                        |
| `mermaidStyle`      | `"default"`       | A style from `MERMAID_STYLES`. Its light or dark variant follows `theme`                             |
| `rawHtml`           | `true`            | Keep sanitized HTML                                                                                  |
| `justifyParagraphs` | `false`           | Justify paragraphs                                                                                   |
| `theme`             | `"light"`         | Diagram colors. An explicit `"light"` or `"dark"` also selects the code palette                      |
| `resolveUrl`        | none              | Rewrite image addresses. It must not be async for `renderToHtml`                                     |
| `sanitize`          | none              | Allow more HTML, as a [hast-util-sanitize](https://github.com/syntax-tree/hast-util-sanitize) schema |
| `wrapper`           | `true`            | Wrap the result in `<div class="rst-content">`, which the stylesheet needs                           |
| `sourceLines`       | `false`           | Add source line numbers as data attributes                                                           |
| `target`            | `"render"`        | `"editor"` also shows unknown components and disallowed content                                      |
| `styleNonce`        | none              | Nonce for diagram styles                                                                             |
| `pipeline`          | none              | A [pipeline](/api/core#parsing) or its options. A ready pipeline replaces `format`                   |

## Preview

| Member                      | Description                                                       |
| --------------------------- | ----------------------------------------------------------------- |
| `dom`                       | The preview element                                               |
| `update(source)`            | Show new text                                                     |
| `flush()`                   | Apply a waiting update now                                        |
| `setOptions(options)`       | Change the options                                                |
| `scrollToLine(line, edge?)` | Scroll to a source line                                           |
| `getTopLine()`              | The source line at the top                                        |
| `onScroll(callback)`        | Called with the top line on scroll                                |
| `onSourceSelect(callback)`  | Called when the reader selects text, with its place in the source |
| `destroy()`                 | Remove the preview                                                |

`onScroll` and `onSourceSelect` return a function that stops listening.

## Changes

Both functions show how a document changed, as formatted text. The input is `{ original, modified }`, two source strings:

```ts
import { createDiff } from "@raasta/renderer";

const diff = createDiff(document.getElementById("diff")!, { format: "md" });
diff.update({ original, modified });
```

They take the [options above](#options) and these:

| Option           | Default     | Description                                                        |
| ---------------- | ----------- | ------------------------------------------------------------------ |
| `layout`         | `"unified"` | One page, or `"split"` for side by side                            |
| `context`        | `2`         | Unchanged blocks kept around a change. `false` folds nothing       |
| `collapsed`      | `true`      | Whether unchanged sections start collapsed                         |
| `toolbar`        | `true`      | Counter, next and previous buttons, fold toggle, and layout switch |
| `overview`       | `true`      | Color-coded change markers along the scrollbar                     |
| `onLayoutChange` | none        | Called when the reader switches the layout                         |
| `onShowSource`   | none        | Called when the reader asks for changes that the page doesn't show |

`renderDiffToHtml` uses only `layout`, because its HTML has no scripts.

| Member                         | Description                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `dom`                          | The element of the view                                                                               |
| `summary`                      | `changes` counts the changed places. `hidden` counts changes only in the source, such as front matter |
| `update(input)`                | Compare other text                                                                                    |
| `setOptions(options)`          | Change the options                                                                                    |
| `next()`, `previous()`         | Go to another change and return its number, or 0                                                      |
| `expandAll()`, `collapseAll()` | Expand or collapse all unchanged sections                                                             |
| `destroy()`                    | Remove the view                                                                                       |

Give the element a height, such as `height: 80vh` on `diff.dom`, to keep the toolbar in view. Without one, the view is as tall as its text and the page scrolls.

Set the colors with `--rst-diff-added`, `--rst-diff-removed`, `--rst-diff-changed` and `--rst-diff-format`.

## Styles

| Export                                         | Description                                                   |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `rendererCss`                                  | The stylesheet as a string, including KaTeX                   |
| `buildRendererCss(fontUrl?)`                   | The same, with another font location, or `false` for no fonts |
| `katexCss(fontUrl?)`                           | Only the KaTeX part                                           |
| `KATEX_FONTS_CDN`                              | A public address for the fonts, if you want one               |
| `blockSpacing`, `codeCopyCss`, `listMarkerCss` | Parts used by the editor                                      |

## Smaller pieces

| Export                                         | Description                                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------------------- |
| `renderMermaidSvg(code, options?)`             | Draw a diagram as raw SVG text. Sanitize it before use                       |
| `sanitizeMermaidSvg(svg, document, nonce?)`    | Make that SVG safe to insert                                                 |
| `mountMermaidDiagram(element, code, options?)` | Both steps, with loading and error messages. Returns a function that cancels |
| `createCodeCopyButton`                         | The copy button of code blocks                                               |
| `orderedMarkerDigits`                          | Used to align list numbers                                                   |
| `isSafeUrl(url, kind?)`                        | Whether the renderer would keep an address                                   |
