# Troubleshooting

## Direction or the caret looks wrong

**Check your browser extensions first.** Extensions that fix right-to-left pages, such as Auto RTL/LTR Switcher, also change text inside the editor. Raasta keeps its own directions, but some extensions can still interfere. Turn the extension off for that site and reload.

If one block has the wrong direction, its direction may be fixed. Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> until the status bar shows it as automatic.

## The editor stays in source mode

The document has errors that visual mode can't show. Click the error in the message or the status bar to go to it. In MDX, the usual causes are a `{` or `<` meant as plain text, and an HTML tag that isn't closed.

If your documents are plain Markdown, set `format: "md"`. If you need MDX, write `\{` and `\<`.

## Headings, lists or spacing look wrong

Your site's CSS is probably reaching into the editor. Put global resets in a [lower CSS layer](/config/theming#your-site-s-css).

## Formulas have no proper font

The math fonts aren't being served. Check the network panel for missing `.woff2` files, and see [Math fonts](/integrate/vscode#math-fonts).

## `document is not defined`

The editor was created on the server. [Create it in client code](/integrate/javascript#server-side-rendering), or use the [renderer](/integrate/renderer) to show a document.

## `Unknown preset` or `must be PascalCase`

The first means `preset` isn't one of the [built-in names](/config/presets). The second means a registered component's name doesn't start with a capital letter.

## Images can't be pasted

Pasting needs an [`upload` function](/integrate/assets). Also check `accept` and `maxSize`.

## Colors don't change

Set the variables on `.rst-editor`, not on a parent. See [Colors and fonts](/config/theming#colors-and-fonts).

## Still stuck?

Try the same text in the <a href="../../lab/" target="_self">Lab</a>. If it goes wrong there too, [open an issue](https://github.com/ahmz1833/raasta/issues) with the text, your browser, and any extensions you use.
