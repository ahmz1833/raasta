# Web Component

`<raasta-editor>` works in any HTML page or framework and takes part in forms like a `<textarea>`. It is in the `@raasta/editor` package.

```html
<script type="module">
  import "@raasta/editor/element";
</script>

<form method="post" action="/articles">
  <raasta-editor name="body" format="md" mode="wysiwyg">
    <textarea># New article</textarea>
  </raasta-editor>
  <button type="submit">Publish</button>
</form>
```

The import registers the element. The bare module name needs a bundler or an import map. The inner `<textarea>` supplies the starting text, and a `<template>` works too.

## Attributes

| Attribute                                          | Meaning                                           |
| -------------------------------------------------- | ------------------------------------------------- |
| `name`                                             | Form field name                                   |
| `value`                                            | Starting text, if there is no inner `<textarea>`  |
| `format`, `preset`, `mode`, `theme`, `placeholder` | Same as the [options](/config/options)            |
| `locale`, `content-language`, `dir`                | Same as the [language options](/config/languages) |
| `readonly`, `disabled`                             | Prevent editing                                   |
| `style-nonce`                                      | Nonce for strict CSP                              |

For anything else, set the `options` property:

```ts
import type { RaastaEditorElement } from "@raasta/editor/element";

const element = document.querySelector<RaastaEditorElement>("raasta-editor")!;
element.options = { features: { math: false }, chrome: { outline: true } };
```

An attribute wins over the same setting in `options`.

## Properties

| Property  | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| `value`   | Read or replace the text                                                          |
| `options` | Any [editor options](/config/options)                                             |
| `editor`  | The [editor controller](/api/editor), or `null` before the element is on the page |
| `form`    | The form it belongs to                                                            |

## Events

| Event                | When                                                                |
| -------------------- | ------------------------------------------------------------------- |
| `input`              | After each edit                                                     |
| `change`             | When the editor loses focus after a change                          |
| `raasta-change`      | After each edit, with `value` and `dirty` in `event.detail`         |
| `raasta-mode-change` | When the mode changes, with `mode` and `previous` in `event.detail` |

Resetting the form restores the starting text.

## Another tag name

```ts
import { defineRaastaElement } from "@raasta/editor/element";

defineRaastaElement("article-editor");
```
