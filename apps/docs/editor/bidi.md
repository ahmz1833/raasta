# Persian and mixed text

Try the examples from this page here:

<LiveEditor demo="bidi" />

## Direction

Each paragraph, heading, list and table finds its own direction from its letters. A block is right-to-left when more than 30% of its letters are, so a Persian sentence that starts with an English word still reads correctly. Code, math, links' addresses, digits and punctuation don't count.

To choose the direction yourself, press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>. It cycles through:

1. the opposite of the current direction
2. the natural direction, fixed
3. automatic

A fixed direction is saved as one invisible character (LRM or RLM) at the start of the block, so other Markdown tools show it the same way. Going back to automatic removes it.

Symbols typed against a word of the other language, with no space between, stay on their side of that word. `<div`, `C++` and `*.example.com` read correctly inside a Persian sentence, and so does `#سلام` inside an English one. Brackets, quotes and sentence punctuation still follow the paragraph.

## Half-space

<kbd>Shift</kbd>+<kbd>Space</kbd> types a half-space (ZWNJ). <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>2</kbd> does the same. The status bar shows when the caret is next to one, and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> shows all invisible characters.

![Typing a Persian word with Shift+Space. An amber mark shows the half-space and the status bar lights up.](../../../docs/images/persian-half-space.gif)

## The caret between Persian and English

Where Persian meets English, one spot on the screen can be two different places in the text. The caret stops at both. Its small arrow sits on the side where your typing will appear and points the way that text grows.

![The caret moves left through a Persian sentence containing the word React and stops twice at each side of the word.](../../../docs/images/mixed-text-caret.gif)

- <kbd>←</kbd> and <kbd>→</kbd> always move the way they point, and go through a wrapped paragraph row by row.
- <kbd>Home</kbd> and <kbd>End</kbd> go to the edge of the paragraph, even when it starts or ends in the other direction. On macOS use <kbd>Cmd</kbd>+<kbd>←</kbd> and <kbd>→</kbd>.
- Hold <kbd>Shift</kbd> with any of these to select.
- <kbd>Ctrl</kbd>+<kbd>←</kbd> and <kbd>→</kbd> move by word, also always the way they point. Use <kbd>Option</kbd> on macOS.

## Cleaning pasted Persian

When the content language is Persian, pasted text is tidied:

- Arabic ye and kaf become their Persian forms.
- Repeated half-spaces, and half-spaces next to a space, are removed.
- Leftover direction control characters are removed.

Code, math, links and component properties are left alone. Turn this off with `features.normalizePersianOnPaste`. To convert digits as well, set `features.pasteDigits` to `"persian"` or `"latin"`.

## Line numbers

In source mode, line numbers sit on the right for a mostly right-to-left document and on the left otherwise. Fix their side with `layout.lineNumberPosition`.
