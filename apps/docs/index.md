---
title: Introduction
---

# Raasta documentation

Raasta is a Markdown and MDX editor you embed in your own app. It is built for Persian and other right-to-left languages from the start, and works just as well for English. It needs no framework, and there are bindings for React.

<LiveEditor demo="intro" />

## What you get

- **Three modes.** Edit visually, edit the source, or see both side by side. See [Modes](/editor/modes).
- **Correct mixed-direction text.** Each block finds its own direction, and the caret behaves where Persian meets English. See [Persian and mixed text](/editor/bidi).
- **Your source, kept.** The value is always Markdown or MDX. Blocks you don't edit keep their original text.
- **MDX without running code.** You register the components a document may use. Nothing in a document is executed. See [MDX components](/integrate/components).
- **A renderer.** Turn the same documents into HTML on a server or in the browser. See [Rendering without an editor](/integrate/renderer).

Your app keeps control of storage, uploads and the list of components.

## Where to start

- **Adding Raasta to an app:** [install it](/guide/install), then [mount your first editor](/guide/quick-start).
- **Editing files in VS Code:** install the [VS Code extension](/guide/vscode).
- **Writing in Raasta:** read [Writing and formatting](/editor/writing) and the [keyboard shortcuts](/editor/shortcuts).
- **Trying settings:** the <a href="../lab/" target="_self">Lab</a> lets you change presets, modes and features without writing code.

## Packages

| Package            | Use it for                                            |
| ------------------ | ----------------------------------------------------- |
| `@raasta/editor`   | The complete editor and the `<raasta-editor>` element |
| `@raasta/react`    | The editor as a React component                       |
| `@raasta/renderer` | HTML and previews without an editor                   |
| `@raasta/core`     | Parsing, direction and Persian text utilities         |
| `@raasta/source`   | The CodeMirror source engine alone                    |
| `@raasta/wysiwyg`  | The ProseMirror visual engine alone                   |

Most apps need only one of the first three. `@raasta/editor` also exports everything from `@raasta/core`.
