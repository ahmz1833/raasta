# Editor

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(element, options);
```

`createEditor` adds the editor inside `element`. [`options`](/config/options) can be left out. The result is an `EditorController`.

## Document

| Method                      | Description                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `getValue()`                | The current source                                                                                                                         |
| `setValue(value, options?)` | Replace it. `emit: true` also sends `change`, and `markClean: true` counts it as saved. `revealChange: true` moves the caret to the change |
| `isDirty()`                 | Whether it differs from the last saved state                                                                                               |
| `markClean()`               | Count the current text as saved                                                                                                            |
| `validate()`                | The [problems](#problems) in the source                                                                                                    |
| `insertText(text)`          | Insert plain text at the caret                                                                                                             |
| `insertMarkdown(markdown)`  | Insert formatted content at the caret                                                                                                      |

## Mode and options

| Method                    | Description                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `getMode()`               | `"wysiwyg"`, `"source"` or `"split"`                                               |
| `setMode(mode, options?)` | Switch. Returns `{ ok, mode, diagnostics }`. `force: true` switches despite errors |
| `getOptions()`            | The full settings in use                                                           |
| `updateOptions(options)`  | [Change settings](/config/options#change-options-later)                            |

## Commands and selection

| Method                 | Description                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `exec(command, args?)` | Run a [command](/api/commands). Returns whether it did anything                                                             |
| `can(command)`         | Whether it is available now                                                                                                 |
| `getSelectionInfo()`   | The [selection](#selection)                                                                                                 |
| `focus()`              | Move the caret into the editor                                                                                              |
| `openFind(options?)`   | Open [find](/editor/writing#find-and-replace). `replace: true` shows the replace row. Returns `false` when it is turned off |

## Life cycle

| Member               | Description                                                 |
| -------------------- | ----------------------------------------------------------- |
| `root`               | The `.rst-editor` element                                   |
| `on(event, handler)` | Listen to an event. Returns a function that stops listening |
| `getEngine()`        | The active [engine](/api/engines), for advanced use         |
| `destroy()`          | Remove the editor and cancel uploads                        |

## Events

| Event             | Data                        | When                            |
| ----------------- | --------------------------- | ------------------------------- |
| `ready`           |                             | The editor has started          |
| `change`          | `value`, `dirty`            | The user edited the document    |
| `modeChange`      | `mode`, `previous`          | The mode changed                |
| `layoutChange`    | `layout`                    | The user changed View options   |
| `modeBlocked`     | `requested`, `diagnostics`  | Errors prevented visual mode    |
| `diagnostics`     | `diagnostics`               | The list of problems changed    |
| `selectionChange` | the [selection](#selection) | The caret or selection moved    |
| `focus`, `blur`   |                             | The editor gained or lost focus |
| `uploadStart`     | `id`, `file`                | An upload began                 |
| `uploadProgress`  | `id`, `fraction`            | It progressed                   |
| `uploadEnd`       | `id`, `ref` or `error`      | It finished or failed           |
| `destroy`         |                             | The editor is being removed     |

## Selection

| Field           | Description                                                  |
| --------------- | ------------------------------------------------------------ |
| `line`          | Source line of the caret, from 1. Approximate in visual mode |
| `dir`           | Direction of the current block                               |
| `dirOverride`   | The direction fixed by the user, or `"auto"`                 |
| `empty`         | Whether nothing is selected                                  |
| `selectedChars` | Number of selected characters                                |
| `active`        | Active commands, such as `{ bold: true, heading: 2 }`        |
| `nearZwnj`      | Whether the caret is next to a half-space                    |

## Problems

`validate()` and the `diagnostics` event use this shape:

| Field            | Description                               |
| ---------------- | ----------------------------------------- |
| `severity`       | `"error"`, `"warning"` or `"info"`        |
| `code`           | One of the codes below                    |
| `message`        | An English explanation                    |
| `params`         | Values for a translated message           |
| `line`, `column` | Position, from 1                          |
| `from`, `to`     | Position as offsets in the source, from 0 |

| Code                           | Meaning                               |
| ------------------------------ | ------------------------------------- |
| `mdx-syntax`                   | The MDX can't be read                 |
| `esm-disallowed`               | `import` or `export`                  |
| `expression-disallowed`        | A `{…}` expression                    |
| `unknown-component`            | A component you didn't register       |
| `invalid-prop`, `missing-prop` | A wrong or missing component property |
| `raw-html-disallowed`          | HTML while `rawHtml` is off           |
| `jsx-disallowed`               | A component where components are off  |
| `unsafe-url`                   | An address such as `javascript:`      |
| `frontmatter-syntax`           | Broken front matter                   |

## Styles

| Export                                          | Description                                     |
| ----------------------------------------------- | ----------------------------------------------- |
| `editorCss`                                     | The full stylesheet as a string                 |
| `buildEditorCss({ katexFontsUrl })`             | The same, with another font location            |
| `injectStyles(root?, { nonce, katexFontsUrl })` | Add the stylesheet to a document or shadow root |
| `applyTheme(element, variables)`                | Set CSS variables on an element                 |
| `themeFromCssVariables(map)`                    | Build those variables from your app's own       |
| `VSCODE_THEME`                                  | A ready map for VS Code                         |

## Outline

Set `chrome.outline` to `true` to show headings beside the editor or above it in narrow layouts. For a standalone preview, use `createPreviewOutline`. Load `outlineCss` alongside the renderer styles and give the preview its own container.

Set `chrome.outlineLayout` in the editor or `layout` in the preview to `auto`, `floating` or `docked`. The default `auto` uses the document margin when space allows. Call `outline.setLayout("docked")` to change an open preview.

```ts
import { createPreviewOutline } from "@raasta/editor";

const outline = createPreviewOutline(preview.dom, { visible: true });
```

Use `outline.show(false)` to close the list and `outline.localize("fa")` to change languages. Call `outline.destroy()` before removing the preview. The optional `preservePosition` callback receives the layout change to run while preserving the reading position.

## Helpers

| Export                          | Description                                                  |
| ------------------------------- | ------------------------------------------------------------ |
| `revealHeading(editor, target)` | Jump to a line number or a heading fragment such as `#intro` |
| `extractHeadings(source)`       | The headings, as `{ level, text, line }`                     |
| `computeOverflow`               | Used by the toolbar to decide which items fit                |

`@raasta/editor` also exports everything in [`@raasta/core`](/api/core). `@raasta/editor/element` exports `defineRaastaElement` and the `RaastaEditorElement` type for the [Web Component](/integrate/web-component).
