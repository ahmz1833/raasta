# Options

Pass these to `createEditor`, to the React component as props, or to the Web Component through its `options` property. Change most of them later with `editor.updateOptions({ … })`.

## General

| Option            | Default                | Meaning                                                                              |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------ |
| `preset`          | `"cms"`                | A [preset](/config/presets) name or your own preset                                  |
| `format`          | `"mdx"`                | `"md"` for plain Markdown, `"mdx"` for MDX                                           |
| `value`           | `""`                   | The starting document                                                                |
| `mode`            | from the preset        | `"wysiwyg"`, `"source"` or `"split"`                                                 |
| `locale`          | `"en"`                 | Interface language, `"en"` or `"fa"`                                                 |
| `contentLanguage` | same as `locale`       | Language of the document, such as `"en-GB"` or `"ar"`                                |
| `dir`             | from `contentLanguage` | Direction of blocks that have no letters                                             |
| `uiDir`           | from `locale`          | Direction of the toolbar and menus                                                   |
| `messages`        |                        | Replacements for [interface text](/config/languages#change-the-wording)              |
| `placeholder`     | built-in hint          | Text shown in an empty document                                                      |
| `readOnly`        | `false`                | Show the document without allowing edits                                             |
| `theme`           | `"auto"`               | `"light"`, `"dark"`, or `"auto"` to follow the system                                |
| `mermaidStyle`    | `"default"`            | Mermaid diagram style                                                                |
| `className`       |                        | Extra CSS class for the editor element                                               |
| `components`      | `[]`                   | [MDX components](/integrate/components) a document may use                           |
| `assets`          |                        | Your [upload and file picker](/integrate/assets)                                     |
| `extensions`      |                        | [Extra toolbar items, menu items and plugins](/config/toolbar)                       |
| `onChange`        |                        | Called with the new source and the editor after each edit                            |
| `onOpenLink`      | opens a new tab        | Called when the user opens a link                                                    |
| `history`         |                        | Your own [undo and redo](/integrate/vscode#in-a-webview), instead of the editor's    |
| `injectStyles`    | `true`                 | `false` if you load the [stylesheet](/config/theming#load-the-css-yourself) yourself |
| `styleNonce`      |                        | Nonce for [strict CSP](/integrate/vscode#content-security-policy)                    |
| `katexFontsUrl`   | bundled fonts          | Where to load math fonts from, or `false` for none                                   |
| `name`            |                        | Form field name, used by the Web Component                                           |

## Features

`features` decides what a document may contain and how editing behaves.

### Content

| Feature             | Default                          | Meaning                                                                          |
| ------------------- | -------------------------------- | -------------------------------------------------------------------------------- |
| `modes`             | `["wysiwyg", "source", "split"]` | Modes the user can choose. The first is the fallback                             |
| `gfmTables`         | `true`                           | Tables                                                                           |
| `taskLists`         | `true`                           | Checkboxes in lists                                                              |
| `strikethrough`     | `true`                           | `~~text~~`                                                                       |
| `autolinks`         | `true`                           | Turn web addresses into links                                                    |
| `math`              | `true`                           | LaTeX formulas                                                                   |
| `mermaid`           | `true`                           | Draw `mermaid` code blocks                                                       |
| `callouts`          | `true`                           | `> [!note]` boxes                                                                |
| `codeBlocks`        | `true`                           | Offer code blocks in the toolbar and menus                                       |
| `images`            | `true`                           | Offer images in the toolbar and menus                                            |
| `frontmatter`       | `true`                           | YAML at the start of the document                                                |
| `rawHtml`           | `true`                           | HTML in the document. It is always sanitized when shown                          |
| `customJsx`         | `true`                           | MDX syntax and components. Always off with `format: "md"`                        |
| `unknownComponents` | `true`                           | Keep components you didn't register, with a warning. `false` makes them an error |
| `allowEsm`          | `false`                          | Keep `import` and `export` lines. They never run                                 |
| `allowExpressions`  | `false`                          | Keep `{expressions}`. They never run                                             |

### Editing

| Feature             | Default | Meaning                                                                               |
| ------------------- | ------- | ------------------------------------------------------------------------------------- |
| `inputRules`        | `true`  | Convert [typed Markdown](/editor/writing#markdown-you-can-type) in visual mode        |
| `smartPairs`        | `true`  | Close brackets and quotes, and wrap a selection with them                             |
| `tabIndents`        | `false` | Keep [Tab in the text](/editor/writing#tab-key) instead of moving to the next control |
| `findReplace`       | `true`  | [Find and replace](/editor/writing#find-and-replace) with Ctrl+F and Ctrl+H           |
| `spellcheck`        | `false` | The browser's spell checker                                                           |
| `scrollSync`        | `true`  | Scroll both split panes together                                                      |
| `justifyParagraphs` | `false` | Justify paragraphs in visual mode and the preview                                     |

### Persian

| Feature                   | Default                                              | Meaning                                                                    |
| ------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------- |
| `zwnjShortcuts`           | `true`                                               | Half-space shortcuts and toolbar button                                    |
| `showInvisibles`          | `false`                                              | Show half-spaces and other invisible characters                            |
| `normalizePersianOnPaste` | `false`, or `true` when `contentLanguage` is Persian | [Tidy pasted Persian](/editor/bidi#cleaning-pasted-persian)                |
| `pasteDigits`             | `"keep"`                                             | Convert pasted digits to `"persian"` or `"latin"`, as part of that tidying |

### Source view

| Feature             | Default | Meaning                    |
| ------------------- | ------- | -------------------------- |
| `sourceLineNumbers` | `true`  | Line numbers               |
| `sourceActiveLine`  | `true`  | Highlight the current line |
| `sourceWordWrap`    | `true`  | Wrap long lines            |
| `sourceMonospace`   | `true`  | Use the monospace font     |

## Chrome

`chrome` controls the interface around the text.

| Option         | Default  | Meaning                                                                              |
| -------------- | -------- | ------------------------------------------------------------------------------------ |
| `toolbar`      | `"full"` | `"full"`, `"compact"`, `"floating"`, `"none"`, or a [list of items](/config/toolbar) |
| `bubbleMenu`   | `true`   | Formatting menu over selected text                                                   |
| `slashMenu`    | `true`   | Block menu when you type `/`                                                         |
| `modeSwitcher` | `true`   | Mode buttons. Pass a list to show only some modes                                    |
| `statusBar`    | `true`   | `false`, or an object that turns single parts off                                    |
| `blockHandles` | `false`  | Handles beside blocks for moving and changing them                                   |
| `outline`      | `false`  | List of headings                                                                     |

The parts of the status bar are `wordCount`, `mode`, `dir`, `zwnjIndicator` and `diagnostics`:

```ts
createEditor(host, { chrome: { statusBar: { mode: false, zwnjIndicator: false } } });
```

## Layout

| Option                 | Default   | Meaning                                                         |
| ---------------------- | --------- | --------------------------------------------------------------- |
| `minHeight`            | `"16rem"` | Smallest height                                                 |
| `maxHeight`            | `"none"`  | Largest height before the editor scrolls                        |
| `height`               | `"auto"`  | A fixed height. The editor then scrolls inside                  |
| `contentMaxWidth`      | `"52rem"` | Width of the text column                                        |
| `splitRatio`           | `0.5`     | Share of the source pane in split mode, from 0 to 1             |
| `splitCollapseWidthPx` | `720`     | Below this width, split mode uses tabs                          |
| `toolbarOverflow`      | `"menu"`  | When the toolbar is too long: `"menu"`, `"wrap"` or `"scroll"`  |
| `lineNumberPosition`   | `"auto"`  | `"left"`, `"right"`, or `"auto"` to follow the text             |
| `zoom`                 | `1`       | Text size, from 0.5 to 2 times `--rst-font-size`                |
| `lineSpacing`          | `1`       | Multiplies line height and the space between blocks, 0.7 to 1.5 |
| `fontFamily`           | `""`      | Font of the document. See [Fonts](/config/theming#fonts)        |
| `codeFontFamily`       | `""`      | Font of code and monospace source                               |

People can change `zoom`, `lineSpacing` and `lineNumberPosition` in the **View options** menu. Listen to `layoutChange` to remember their choice:

```ts
editor.on("layoutChange", ({ layout }) => {
  const saved = JSON.parse(localStorage.getItem("editor-layout") ?? "{}");
  localStorage.setItem("editor-layout", JSON.stringify({ ...saved, ...layout }));
});
```

## Change options later

```ts
editor.updateOptions({
  theme: "dark",
  features: { spellcheck: true },
});
```

`features`, `chrome`, `layout`, `extensions` and `messages` are merged with the current values. The document, and normally the selection and undo history, are kept. Changing what a document may contain, such as `math` or `rawHtml`, rebuilds the editing area and clears the undo history.
