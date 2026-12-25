# Writing and formatting

Everything here works in visual mode. In source mode you write the same Markdown directly.

## Three ways to format

- **Type Markdown.** `## ` starts a heading and `**bold**` becomes bold. Press <kbd>Backspace</kbd> right after a conversion to undo it.
- **Type `/`** to open a menu of blocks. Keep typing to filter it.
- **Select text** to open a small formatting menu.

## Markdown you can type

| Type                                                     | You get                                           |
| -------------------------------------------------------- | ------------------------------------------------- |
| `# ` to `###### `                                        | Heading 1 to 6                                    |
| `- `, `* ` or `+ `                                       | Bulleted list                                     |
| `1. ` or `1) `                                           | Numbered list. Persian and Arabic digits work too |
| `[ ] ` or `[x] `                                         | Task list item                                    |
| `> `                                                     | Quote                                             |
| `> [!note] `                                             | Callout                                           |
| ` ``` ` and a language, then <kbd>Enter</kbd> or a space | Code block                                        |
| `$$` then <kbd>Enter</kbd>                               | Math block                                        |
| `\| Name \| Age \|` then <kbd>Enter</kbd>                | Table with those headers                          |
| `---`                                                    | Divider                                           |
| `**bold**` or `__bold__`                                 | Bold                                              |
| `*italic*` or `_italic_`                                 | Italic                                            |
| `~~text~~`                                               | Strikethrough                                     |
| `` `code` ``                                             | Inline code                                       |
| `$x^2$`                                                  | Inline math                                       |
| `[text](https://example.com)`                            | Link                                              |
| `![alt](image.png)`                                      | Image                                             |

Set [`features.inputRules`](/config/options#features) to `false` to turn these conversions off.

## Lists

<kbd>Enter</kbd> adds an item, and <kbd>Enter</kbd> on an empty item leaves the list. <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> change the level. Click a checkbox to tick a task.

## The Tab key {#tab-key}

Outside lists, tables and code, <kbd>Tab</kbd> moves to the next control on the page, as it does in any web form. In an app where people mostly write, set [`features.tabIndents`](/config/options#features) to `true`. <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> then indent text in source mode, and do nothing to a paragraph in visual mode.

To leave the text with the keyboard, press <kbd>Esc</kbd> and then <kbd>Tab</kbd>. This works with either setting.

## Tables

<kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> move between cells, and <kbd>Enter</kbd> moves to the cell below. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> leaves the table. With the caret in a table, a small toolbar adds, moves, aligns and deletes rows and columns.

A table whose first row is Persian starts with its first column on the right.

## Callouts

```md
> [!warning] Before you upgrade
> Make a backup first.
```

Raasta has names and colors for `note`, `tip`, `info`, `warning` and `danger`. The title is optional. Add `-` after the bracket for a callout that starts closed, or `+` for one that starts open and can be closed:

```md
> [!tip]- More details
> Hidden until the reader opens it.
```

## Code

Name the language after the opening fence to color the code. Raasta knows JavaScript, TypeScript, JSX, TSX, JSON, HTML, CSS, Markdown, Bash, Python, Go, Rust, Java, C, C++, C#, PHP, Ruby, SQL, YAML, TOML and diffs, with common short names such as `py` and `sh`. Code stays left-to-right, even inside Persian text.

Press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to leave a code block. Inside one, <kbd>Ctrl</kbd>+<kbd>/</kbd> turns a line into a comment instead of switching modes.

## Math

Math uses LaTeX, drawn by [KaTeX](https://katex.org/docs/supported).

```md
Inline: $a^2 + b^2 = c^2$

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$
```

A `$` followed by a space, or a price such as `$5`, stays plain text.

## Diagrams

A `mermaid` code block is drawn as a diagram. See the [Mermaid documentation](https://mermaid.js.org/intro/) for its syntax.

````md
```mermaid
flowchart LR
  Draft --> Review --> Publish
```
````

## Links and images

Press <kbd>Ctrl</kbd>+<kbd>K</kbd> to add or edit a link, and <kbd>Ctrl</kbd>+click to open one. Paste or drop an image to upload it, if your app [supports uploads](/integrate/assets).

## Wrap a selection

Select text and type a backtick to make it inline code, or `$` to make it a formula. Typing `(`, `[`, `{`, `«` or a quotation mark puts the pair around the selection.

## Front matter

YAML between two `---` lines at the very start of a document is kept as front matter. Add it from the `/` menu.

## Pasting

Text from Word, Google Docs and web pages keeps its structure, such as headings, lists, tables and links, and loses its fonts and colors. Pasted Markdown is recognized and formatted.

## Find and replace {#find-and-replace}

<kbd>Ctrl</kbd>+<kbd>F</kbd> opens the find box in every mode, and <kbd>Ctrl</kbd>+<kbd>H</kbd> opens it with the replace row (<kbd>Cmd</kbd>+<kbd>Option</kbd>+<kbd>F</kbd> on macOS). Selected text is searched right away. <kbd>Enter</kbd> and <kbd>Shift</kbd>+<kbd>Enter</kbd> go to the next and the previous match, and <kbd>Esc</kbd> returns to the text with the match selected.

The three buttons in the box match case, match whole words, and use a regular expression. In a regular expression, the replacement can contain `$1` for the first group and `$&` for the whole match. A half-space does not end a word. The Persian and Arabic forms of ی and ک match each other unless you match case.

Visual mode searches the text and the code, math and HTML blocks. Link addresses, inline math, image descriptions, callout titles and component settings are found in source mode.

Set [`features.findReplace`](/config/options#features) to `false` to turn the box off. <kbd>Ctrl</kbd>+<kbd>F</kbd> then goes to the browser or your app.
