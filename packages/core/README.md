# @raasta/core

Markdown and MDX parsing, diagnostics, serialization, configuration and BiDi utilities for Raasta. This package works without a browser.

## Install

Review the [KaTeX override](https://github.com/ahmz1833/raasta/blob/main/docs/INSTALL.md#configure-katex) before changing any existing application overrides.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/core
```

## Usage

Use the pipeline to validate input before opening a document in a visual editor.

```js
import { createPipeline } from "@raasta/core";

const pipeline = createPipeline({ format: "mdx" });
const result = pipeline.parse("# New article");
if (!result.ok) console.warn(result.diagnostics);
```

The [editor](https://www.npmjs.com/package/@raasta/editor) re-exports these functions and types for browser integrations.

[Integration guide](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md) · [Try Raasta](https://ahmz1833.github.io/raasta/lab/) · [GPL-3.0-only](https://github.com/ahmz1833/raasta/blob/main/LICENSE)
