# Raasta

A Markdown and MDX editor for VS Code that gets Persian, Arabic and mixed-direction text right.

![Split mode: Markdown source with Persian and English text on one side and its preview on the other](media/split-dark.png)

Each paragraph, list item and table cell takes its direction from its own text. Code, links and formulas stay left to right inside a Persian sentence, and the caret goes where you expect at the point where two directions meet.

## Three modes

Files open in **split** mode, with the source and the preview side by side. Switch at the end of the toolbar at any time.

- **Visual** edits the formatted text directly, with tables, task lists, callouts, formulas and code blocks.
- **Source** edits the Markdown, with the direction of each line set by its text.
- **Split** shows both and keeps them scrolled together.

![Visual mode in a light theme](media/visual-light.png)

Set `raasta.wysiwyg.showOutline` to `true` to show the outline in visual mode. It sits beside the text or above it in narrow editors. Use the outline button to collapse or reopen it.

Choose `auto`, `floating` or `docked` with `raasta.outlineLayout` for both outlines. The default `auto` floats in the margin when space allows. Use the pin button to dock or float the panel.

## Preview only

To read a file without editing it, run **Raasta: Open Preview**, or choose **Raasta Preview** in the editor menu at the top right of the tab. The preview updates as the file changes, and links to other Markdown files open as a preview too.

Use **Outline** to jump to a heading or collapse its subsections. The current section is highlighted as you scroll. In narrow previews, choosing a heading closes the outline. Press **Escape** to close it without jumping. The toggle affects only this preview. Set `raasta.preview.showOutline` to `true` to open previews with the outline visible.

## Changes

**Show Changes in Raasta** shows what changed as formatted text. You find the button in two places:

- At the top of any text diff of a Markdown or MDX file, such as one from Source Control or Timeline.
- At the top of a file open in Raasta, once it differs from the last commit.

Old and new text appear on one page, or side by side. Press `Alt+F5` and `Shift+Alt+F5` to go through the changes. Unchanged sections collapse automatically around each change; use **Expand all** / **Collapse all** in the toolbar (or the **Expand All Unchanged Sections** / **Collapse All Unchanged Sections** commands) to toggle them, and configure `raasta.diffContext` and `raasta.diffCollapseUnchanged` for live defaults. Some changes don't show on a formatted page, such as front matter. Raasta counts those and links to the text diff, and **Show Text Diff** takes you back at any time.

To mark the changes in the diff tab itself, choose **Raasta Preview** in the editor menu at its top right. The old version is on the left and the new one on the right, their blocks line up, and both scroll together (unchanged sections stay expanded there so both halves stay aligned).

The view is read-only. Images always come from your current files, so a replaced picture isn't marked as a change.

## Works like the rest of VS Code

- Undo, save, auto save, hot exit and changes from outside behave as in the text editor.
- Opening a file never changes it. When you edit, only the text you changed is written, and line endings stay as they are.
- Colors and fonts follow your VS Code theme, including the high contrast themes.
- Changes in Git open in the normal text diff first.
- Pasted and dropped images are saved next to the document. Links open the file in your workspace, or the browser.
- MDX components, imports and expressions stay as text. Raasta never runs them.

## Using the text editor

Raasta opens `.md` and `.mdx` files by default. The **Open in Text Editor** button at the top of the tab opens the same file as text, and **Open in Raasta** goes back.

To keep the text editor as the default, add this to your settings:

```json
"workbench.editorAssociations": {
  "*.md": "default",
  "*.mdx": "default"
}
```

Files larger than 500 KB open in the text editor.

## Settings

| Setting                          | Values                                 | Meaning                                                                                                                           |
| -------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `raasta.outlineLayout`           | `auto` (default), `floating`, `docked` | Position the outline in visual mode and previews                                                                                  |
| `raasta.preview.showOutline`     | `false` (default), `true`              | Open the outline in read-only previews                                                                                            |
| `raasta.wysiwyg.showOutline`     | `false` (default), `true`              | Show the outline in visual mode                                                                                                   |
| `raasta.startMode`               | `split` (default), `visual`, `source`  | Mode in which a file opens                                                                                                        |
| `raasta.zoom`                    | `50` to `200`, default `100`           | Text size in percent of the editor font size                                                                                      |
| `raasta.lineSpacing`             | `0.7` to `1.5`, default `0.8`          | Line height and space between blocks                                                                                              |
| `raasta.fontFamily`              | Font names                             | Fonts for previews and visual mode                                                                                                |
| `raasta.sourceFontFamily`        | Font names                             | Fonts for Markdown source (falls back to code/editor font)                                                                        |
| `raasta.mermaidStyle`            | `default` or another diagram style     | Choose `classic`, `neo`, `redux` or `redux-color` for visual mode, previews and diffs                                             |
| `raasta.codeFontFamily`          | Font names                             | Fonts for inline code and code blocks                                                                                             |
| `raasta.justifyParagraphs`       | `false` (default), `true`              | Justify paragraphs in visual mode and previews                                                                                    |
| `raasta.wordWrap`                | `true` (default), `false`              | Wrap long lines in the Markdown source                                                                                            |
| `raasta.lineNumbers`             | `true` (default), `false`              | Show line numbers in the Markdown source                                                                                          |
| `raasta.lineNumberPosition`      | `auto` (default), `left`, `right`      | Side of the line numbers                                                                                                          |
| `raasta.highlightActiveLine`     | `true` (default), `false`              | Highlight the current line in the Markdown source                                                                                 |
| `raasta.sourceMonospace`         | `true` (default), `false`              | Use a monospace font in the Markdown source                                                                                       |
| `raasta.showInvisibles`          | `false` (default), `true`              | Show invisible characters (ZWNJ, NBSP, bidi marks)                                                                                |
| `raasta.smartPairs`              | `true` (default), `false`              | Auto-close brackets, quotes and inline Markdown delimiters                                                                        |
| `raasta.inputRules`              | `true` (default), `false`              | Convert Markdown shortcuts while typing in visual mode                                                                            |
| `raasta.scrollSync`              | `true` (default), `false`              | Keep source and preview scrolled together in split mode                                                                           |
| `raasta.spellcheck`              | `false` (default), `true`              | Enable browser spellcheck while editing                                                                                           |
| `raasta.normalizePersianOnPaste` | `auto` (default), `on`, `off`          | Normalize Arabic yeh/kaf and spacing when pasting Persian text                                                                    |
| `raasta.pasteDigits`             | `keep` (default), `persian`, `latin`   | Digit conversion on Persian paste (`persian`: Arabic-Indic to Persian, keeping Latin; `latin`: Persian and Arabic-Indic to Latin) |
| `raasta.diffLayout`              | `unified` (default), `split`           | Changes on one page or side by side                                                                                               |
| `raasta.diffCollapseUnchanged`   | `true` (default), `false`              | Automatically collapse unchanged sections                                                                                         |
| `raasta.diffContext`             | `0` to `50`, default `2`               | Unchanged blocks kept before and after each change                                                                                |
| `raasta.interfaceLanguage`       | `auto` (default), `en`, `fa`           | Language of the toolbar, menus and messages                                                                                       |

You can also change zoom, line spacing and the line number side under **View options** in the toolbar; Raasta saves those choices in your settings. Toggling source options or invisible characters from the toolbar applies to the open tab and stays intact when unrelated settings change. By default, previews and visual mode use VS Code's UI font together with the bundled Arabic-script Vazirmatn for Persian letters. Don't end `raasta.fontFamily` with a generic name such as `serif`, because the system may then pick another Persian font.

## Good to know

- An edited block can be written back in a slightly different Markdown style. Blocks you don't touch stay exactly as they were.
- VS Code for the Web is not supported yet.

[Report a problem](https://github.com/ahmz1833/raasta/issues) · [Raasta as a library](https://github.com/ahmz1833/raasta#readme) · GPL-3.0-only
