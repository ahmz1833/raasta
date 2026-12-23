# Your first editor

This page mounts an editor, saves what the user writes, and loads another document into it. [Install `@raasta/editor`](/guide/install) first, including the KaTeX setting.

## Mount it

Add a container to your page:

```html
<div id="editor"></div>
```

Create the editor after that element exists:

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor")!, {
  format: "md",
  value: "# Hello\n\nStart writing here.",
});
```

Styles load by themselves. Without other options you get the `cms` preset: visual mode, the full toolbar and a status bar, with an English interface.

::: tip Markdown or MDX?
The default format is `mdx`, where `{` and `<` have special meaning. Use `format: "md"` unless your documents contain MDX components.
:::

## Save changes

`onChange` receives the full source after each edit:

```ts
const editor = createEditor(document.getElementById("editor")!, {
  format: "md",
  value: localStorage.getItem("draft") ?? "",
  onChange(value) {
    localStorage.setItem("draft", value);
  },
});
```

If you save with a button instead, read the value and then mark it as saved:

```ts
async function save() {
  await fetch("/api/article", { method: "PUT", body: editor.getValue() });
  editor.markClean();
}
```

`editor.isDirty()` tells you whether there are unsaved changes.

## Load another document

```ts
editor.setValue(nextArticle, { markClean: true });
```

`setValue` does not call `onChange` unless you pass `emit: true`.

## Persian interface and content

```ts
createEditor(document.getElementById("editor")!, {
  format: "md",
  locale: "fa",
});
```

`locale` sets the interface language and also the default language and direction of the content. To mix them, for example an English toolbar over Persian content, see [Languages](/config/languages).

## Clean up

Call `editor.destroy()` when you remove the editor from the page. The [React component](/integrate/react) and the [Web Component](/integrate/web-component) do this for you.

## Next steps

- Pick a [preset](/config/presets) that fits your page.
- Connect [image uploads](/integrate/assets).
- Show saved documents with the [renderer](/integrate/renderer).
