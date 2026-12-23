# Engines

The editor is a shell around two engines. You only need these packages to build a different shell. Most apps should use [`@raasta/editor`](/api/editor).

## `@raasta/source`

| Export                                       | Description           |
| -------------------------------------------- | --------------------- |
| `createSourceEngine(parent, value, context)` | The CodeMirror engine |
| `sourceCss`                                  | Its stylesheet        |

## `@raasta/wysiwyg`

| Export                                        | Description                                              |
| --------------------------------------------- | -------------------------------------------------------- |
| `createWysiwygEngine(parent, value, context)` | The ProseMirror engine                                   |
| `wysiwygCss`, `wysiwygCoreCss`                | Its stylesheet, with and without menus                   |
| `schema`, `nodes`, `marks`                    | The ProseMirror schema                                   |
| `mdastToDoc`, `docToMdast`, `docToMarkdown`   | Convert between Markdown trees and ProseMirror documents |
| `parseMarkdownFragment`, `serializeSlice`     | The same for part of a document                          |
| `cleanPastedHtml`, `looksLikeMarkdown`        | Used when pasting                                        |
| `directionIconPath`                           | The direction button's icon                              |

## The engine interface

Both functions return an `EditorEngine`, which `editor.getEngine()` also gives you.

| Member                                                    | Description                                               |
| --------------------------------------------------------- | --------------------------------------------------------- |
| `kind`, `dom`, `scrollDOM`                                | Which engine it is, and its elements                      |
| `getValue()`, `setValue(value, options?)`                 | The source. `addToHistory: false` clears the undo history |
| `exec`, `can`, `getSelectionInfo`, `focus`, `hasFocus`    | Commands and selection                                    |
| `insertText`, `insertMarkdown`                            | Insert content                                            |
| `getTopLine`, `scrollToLine`, `setCursorLine`, `onScroll` | Position, in source lines                                 |
| `getDiagnostics`                                          | Problems, in the source engine                            |
| `updateOptions(settings)`                                 | Apply new settings                                        |
| `destroy()`                                               | Remove it                                                 |

The `context` you pass in is an `EngineContext`. It holds the settings, parser and components, and receives changes, selection and upload requests. Its [type definition](https://github.com/ahmz1833/raasta/blob/main/packages/core/src/types.ts) is the reference.
