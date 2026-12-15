# @raasta/wysiwyg

ProseMirror visual editing with Markdown conversion, input rules and BiDi support. This low-level package is for hosts that implement the Raasta engine contract.

## Install

Review the [KaTeX override](https://github.com/ahmz1833/raasta/blob/main/docs/INSTALL.md#configure-katex) before changing any existing application overrides.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/wysiwyg
```

## Usage

For a ready-to-mount wysiwyg editor, install [`@raasta/editor`](https://www.npmjs.com/package/@raasta/editor) and pass `mode: "wysiwyg"` to `createEditor`.

If your controller supplies an [`EngineContext`](https://github.com/ahmz1833/raasta/blob/main/packages/core/src/types.ts), mount the engine directly.

```js
import { createWysiwygEngine } from "@raasta/wysiwyg";

export function mount(host, context) {
  const engine = createWysiwygEngine(host, "# New article", context);
  return () => engine.destroy();
}
```

Include the exported `wysiwygCss` styles in the host document.

[Integration guide](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md) · [Try Raasta](https://ahmz1833.github.io/raasta/lab/) · [GPL-3.0-only](https://github.com/ahmz1833/raasta/blob/main/LICENSE)
