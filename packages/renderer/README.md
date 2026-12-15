# @raasta/renderer

Standalone rendering for Markdown and declarative MDX, including mixed-direction text, sanitized HTML, GFM and KaTeX.

## Install

Review the [KaTeX override](https://github.com/ahmz1833/raasta/blob/main/docs/INSTALL.md#configure-katex) before changing any existing application overrides.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/renderer
```

## Usage

Use `renderToHtml` for server rendering without a DOM.

```js
import { renderToHtml } from "@raasta/renderer";

const html = renderToHtml("# Hello\n\nRead **more**.", { format: "md" });
```

Use `renderToDom` or `createPreview` in the browser. Include the exported `rendererCss` stylesheet once per document. Register only trusted component renderers.

[Integration guide](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md) · [Try Raasta](https://ahmz1833.github.io/raasta/lab/) · [GPL-3.0-only](https://github.com/ahmz1833/raasta/blob/main/LICENSE)
