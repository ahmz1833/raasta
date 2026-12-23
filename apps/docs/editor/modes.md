# Modes

Raasta edits one document in three ways. Switching keeps the text, and restores your place in it as closely as possible.

| Mode   | What it is                                   | Option value |
| ------ | -------------------------------------------- | ------------ |
| Visual | Formatted text you edit directly             | `wysiwyg`    |
| Source | The Markdown or MDX text, with syntax colors | `source`     |
| Split  | Source next to a live preview                | `split`      |

Switch with the buttons in the toolbar. <kbd>Ctrl</kbd>+<kbd>/</kbd> moves between visual and source, and <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>P</kbd> opens split. Use <kbd>Cmd</kbd> instead of <kbd>Ctrl</kbd> on macOS. A preset may offer only some of the modes.

## Visual

Click a formula, diagram or HTML block to edit its source, and press <kbd>Escape</kbd> to go back to the result. Blocks you don't touch keep their exact original Markdown. A block you edit may be written out in Raasta's standard style.

## Source

Source mode adds line numbers, problem markers, completion for code languages and callouts, and find and replace with <kbd>Ctrl</kbd>+<kbd>F</kbd>. **View options** in the toolbar controls line numbers, line highlighting, wrapping and the monospace font.

## Split

The two panes scroll together. Select or double-click text in the preview to jump to its source. When the editor is narrower than 720 pixels, the panes become tabs. Change that width with [`layout.splitCollapseWidthPx`](/config/options#layout).

## Zoom and line spacing

**View options** in the toolbar also has the zoom and the line spacing, in every mode. They change how the text looks in the editor, not the document. The toolbar keeps its size.

## When visual mode is refused

Visual mode needs a document it can read. If the source has errors, such as an unclosed MDX tag, Raasta stays in source mode and lists them. Click an error to go to its line. **Switch anyway** opens visual mode regardless.

From code, check the result:

```ts
const result = editor.setMode("wysiwyg");
if (!result.ok) console.log(result.diagnostics);
```

A document that already has errors when the editor starts opens in source mode, if the preset allows it.
