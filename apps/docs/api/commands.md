# Commands

Run a command with `editor.exec(name, args)`. The same names are used in [toolbar lists](/config/toolbar).

```ts
editor.exec("bold");
editor.exec("heading", { level: 2 });
```

## Text

| Command                            | Arguments       |
| ---------------------------------- | --------------- |
| `bold`, `italic`, `strike`, `code` |                 |
| `link`                             | `href`, `title` |
| `inlineMath`                       |                 |
| `clearFormatting`                  |                 |
| `undo`, `redo`                     |                 |

## Blocks

| Command                                     | Arguments                                                          |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `paragraph`                                 |                                                                    |
| `heading`                                   | `level`, 1 to 6                                                    |
| `bulletList`, `orderedList`, `taskList`     |                                                                    |
| `blockquote`                                |                                                                    |
| `callout`                                   | `kind`, such as `"tip"`                                            |
| `codeBlock`                                 | `lang`                                                             |
| `mathBlock`, `mermaid`, `hr`, `frontmatter` |                                                                    |
| `table`                                     | `rows`, `cols`                                                     |
| `image`                                     | `src`, `alt`, `title`. Without arguments it opens the image dialog |
| `component`                                 | `name`, `props`. Without arguments it opens the component list     |

## Tables

These need the caret in a table.

| Command                                             | Arguments                                          |
| --------------------------------------------------- | -------------------------------------------------- |
| `addRowBefore`, `addRowAfter`, `deleteRow`          |                                                    |
| `addColumnBefore`, `addColumnAfter`, `deleteColumn` |                                                    |
| `alignColumn`                                       | `align`: `"left"`, `"center"`, `"right"` or `null` |
| `deleteTable`                                       |                                                    |

## Direction and view

| Command                                                                      | Arguments                                                             |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `insertZwnj`                                                                 |                                                                       |
| `toggleDir`                                                                  | `dir`: `"rtl"`, `"ltr"` or `"auto"`. Without it, the direction cycles |
| `toggleInvisibles`                                                           |                                                                       |
| `toggleLineNumbers`, `toggleActiveLine`, `toggleWordWrap`, `toggleMonospace` |                                                                       |

`COMMAND_KEYS`, `HEADING_KEY_PREFIX` and `MODE_KEYS` export the [default shortcuts](/editor/shortcuts).
