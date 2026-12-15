# @raasta/editor

A framework-independent Markdown and MDX editor with visual, source and split views. Raasta supports mixed-direction documents, Persian text, GFM tables, math and registered components.

## Install

Review the [KaTeX override](https://github.com/ahmz1833/raasta/blob/main/docs/INSTALL.md#configure-katex) before changing any existing application overrides.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/editor
```

## Usage

Add `<div id="editor"></div>` to your page and import the editor from your browser bundle. Styles load automatically.

```js
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor"), {
  preset: "cms",
  mode: "split",
  value: "# New article",
});
```

Read the source with `editor.getValue()` and call `editor.destroy()` when removing the host. For a form-associated Web Component, import `@raasta/editor/element` and use `<raasta-editor name="body"></raasta-editor>`.

[Integration guide](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md) · [Try Raasta](https://ahmz1833.github.io/raasta/lab/) · [GPL-3.0-only](https://github.com/ahmz1833/raasta/blob/main/LICENSE)
