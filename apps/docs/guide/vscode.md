# VS Code extension

Raasta is also an editor for the `.md` and `.mdx` files you open in VS Code. You don't need to write any code to use it.

![Raasta in VS Code, with Markdown source on one side and its preview on the other](../../vscode/media/split-dark.png)

## Install

Install [Raasta from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ahmz1833.raasta), or run:

```sh
code --install-extension ahmz1833.raasta
```

You need VS Code 1.129 or later on your computer. VS Code for the Web is not supported yet.

In another editor based on VS Code, download the `.vsix` file from the [extension's releases](https://github.com/ahmz1833/raasta/releases?q=vscode) and run **Extensions: Install from VSIX**.

## Opening files

Markdown and MDX files open in Raasta, in split mode. Use the toolbar to [change the mode](/editor/modes). **Open in Text Editor** at the top of the tab shows the same file as text, and **Open in Raasta** goes back.

To keep the text editor as the default, add this to your settings:

```json
"workbench.editorAssociations": {
  "*.md": "default",
  "*.mdx": "default"
}
```

Files larger than 500 KB always open in the text editor.

## Preview only

To read a file without editing it, run **Raasta: Open Preview**, or choose **Raasta Preview** in the editor menu at the top right of the tab. The preview updates as the file changes, and links to other Markdown files open as a preview too.

## Settings

| Setting                     | Values                                | Meaning                                      |
| --------------------------- | ------------------------------------- | -------------------------------------------- |
| `raasta.startMode`          | `split` (default), `visual`, `source` | Mode in which a file opens                   |
| `raasta.zoom`               | `50` to `200`, default `100`          | Text size in percent of the editor font size |
| `raasta.lineSpacing`        | `0.7` to `1.5`, default `0.8`         | Line height and space between blocks         |
| `raasta.fontFamily`         | Font names                            | Fonts for the document                       |
| `raasta.codeFontFamily`     | Font names                            | Fonts for code and Markdown source           |
| `raasta.lineNumberPosition` | `auto` (default), `left`, `right`     | Side of the line numbers                     |
| `raasta.interfaceLanguage`  | `auto` (default), `en`, `fa`          | Language of the toolbar, menus and messages  |

You can also change zoom, line spacing and the line number side under **View options** in the toolbar. Raasta saves your choice in these settings. Persian letters that your font lacks use Vazirmatn. Don't end the list with a generic name such as `serif`, because the system may then pick another Persian font.

## What to expect

- Undo, save and auto save work as in the text editor, and colors follow your VS Code theme.
- Opening a file never changes it. When you edit, only the text you changed is written.
- Pasted and dropped images are saved next to the document.
- MDX components, imports and expressions stay as text. Raasta never runs them.

See the [extension's changelog](https://github.com/ahmz1833/raasta/blob/main/apps/vscode/CHANGELOG.md) for what's new. To build an extension of your own with Raasta, see [VS Code webviews and CSP](/integrate/vscode).
