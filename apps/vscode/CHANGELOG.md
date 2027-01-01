# Changelog

## Unreleased

- A link to a heading of another file, such as `guide.md#install`, now scrolls to that heading in **Raasta** and **Raasta Preview**. Before, the file opened at the top.
- Split mode: a link to a heading of the same file now scrolls to it when clicked in the preview pane. Before, nothing happened.

## [1.0.1](https://github.com/ahmz1833/raasta/compare/vscode-v1.0.0...vscode-v1.0.1) (2027-01-01)


### Features

* **editor:** add Mermaid styles, fix bidirectional labels and unify code highlighting ([#93](https://github.com/ahmz1833/raasta/issues/93)) ([17f4577](https://github.com/ahmz1833/raasta/commit/17f457748bd1ad0f38e6907750199c621a0d8323))
* **editor:** share interactive outlines across visual mode and VS Code previews ([#90](https://github.com/ahmz1833/raasta/issues/90)) ([2e0894b](https://github.com/ahmz1833/raasta/commit/2e0894b4f8dbd20a1578d8e910132e009f6f31ec))
* **vscode:** configure source fonts, paragraph justification and editing preferences ([#87](https://github.com/ahmz1833/raasta/issues/87)) ([3d8aa85](https://github.com/ahmz1833/raasta/commit/3d8aa85c91cd1f47e760c8b9b480ad1034fdc306))
* **vscode:** configure unchanged diff context and expand or collapse all sections ([#88](https://github.com/ahmz1833/raasta/issues/88)) ([2ab7ef3](https://github.com/ahmz1833/raasta/commit/2ab7ef365cf93d9d27cbd2fec87aab8f5bc901f8))


### Fixes

* **renderer:** target table rows, improve diff contrast, and add overview markers ([#89](https://github.com/ahmz1833/raasta/issues/89)) ([f3e41b9](https://github.com/ahmz1833/raasta/commit/f3e41b926e43d722412e06ee03e3a5c38fd9e9ee))
* **vscode:** keep the same part of the document at the top when the preview look changes ([#78](https://github.com/ahmz1833/raasta/issues/78)) ([cf68671](https://github.com/ahmz1833/raasta/commit/cf68671134a7112c9e2fa8129d9db230b5dc4081))
* **vscode:** keep your place in the preview when changing the editor font size ([#86](https://github.com/ahmz1833/raasta/issues/86)) ([40bdf34](https://github.com/ahmz1833/raasta/commit/40bdf34c8f9639ec1a6dd44d60ec61f7e005e0eb))

## [1.0.0](https://github.com/ahmz1833/raasta/compare/vscode-v0.6.0...vscode-v1.0.0) (2026-12-31)


### Fixes

* scroll to the heading of a link in the preview, in the same file and in other files ([93d23e5](https://github.com/ahmz1833/raasta/commit/93d23e568abfda46aa7e0f18a82339bc57fac195))
* scroll to the heading of a link in the preview, in the same file and in other files ([c31fd96](https://github.com/ahmz1833/raasta/commit/c31fd965237126fd92d0d9b29460d93f06478b7d))
* scroll to the heading of a link in the preview, in the same file and in other files ([d2d33a5](https://github.com/ahmz1833/raasta/commit/d2d33a51adad12379ffc6cee1a94d39f17c110e0))
* scroll to the heading of a link in the preview, in the same file and in other files ([8f02e92](https://github.com/ahmz1833/raasta/commit/8f02e928a92839e274c2d9fee3c0e79b50d4f577))
* **vscode:** keep both halves of a diff from staying blank ([#75](https://github.com/ahmz1833/raasta/issues/75)) ([6c3d405](https://github.com/ahmz1833/raasta/commit/6c3d405babaaa01fe23b2615208d24601f79474c))


### Updates

* update the Raasta library to 1.0.0 ([#60](https://github.com/ahmz1833/raasta/issues/60)) ([9643cda](https://github.com/ahmz1833/raasta/commit/9643cda6bf1a105e7b6776cd7fcc5c2dc89f5ac2))

## [vscode-v0.6.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.6.0) — 2026-12-27

- A diff shown in **Raasta Preview** or **Raasta** now marks what changed. The old and new versions line up and scroll together. Before, they were two separate documents without any marks.
- A diff shown in **Raasta** is now read-only. Before, its right side could be edited. To edit the file, open it on its own or use the text diff.

<details>
<summary>Commit history</summary>

### Features

- mark the changes in a diff shown in Raasta ([b91f725](https://github.com/ahmz1833/raasta/commit/b91f7258c4248d0ea9e1a398788e4190a072c8e7))
- mark the changes in a diff shown in Raasta ([bfcc647](https://github.com/ahmz1833/raasta/commit/bfcc6473aa497d902ae2ca4c4ba074a400be08a9))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.5.0...vscode-v0.6.0)

</details>

## [vscode-v0.5.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.5.0) — 2026-12-25

- Find and replace: Ctrl+F and Ctrl+H open a new box that works in visual, source and split mode, with match case, whole word, regular expressions and replace all.
- Source mode: a selection within the current line is now visible in themes where that line has a solid background color.
- The toolbar, status bar and line numbers now blend in with the editor in every theme, instead of using the color of pop-ups.

<details>
<summary>Commit history</summary>

### Features

- find and replace box for every mode ([e62a9d8](https://github.com/ahmz1833/raasta/commit/e62a9d8110c32802fa29e994a8ff6bf959254cf8))
- use only Raasta's find box in the editor ([34c2995](https://github.com/ahmz1833/raasta/commit/34c29953ba69cbd12342311d123934f46b2b070e))

### Fixes

- match the bars and line numbers to the VS Code theme ([a0c3472](https://github.com/ahmz1833/raasta/commit/a0c3472a8dc2bc7c79de25ae9e8f2be52896810a))
- show the selection on a line with a solid background ([fbee8b3](https://github.com/ahmz1833/raasta/commit/fbee8b34d304f50256a4d9a4c8bf95869014d230))

### Other changes

- check that only Raasta's find box opens ([42f5a6d](https://github.com/ahmz1833/raasta/commit/42f5a6d001c6c99562ebef46d3a53514a4bb623c))
- check the colors of the bars and line numbers ([a0b55d5](https://github.com/ahmz1833/raasta/commit/a0b55d56d471a24e473ade0e2b514bc270f737e1))
- describe the current line selection fix ([8b99c4d](https://github.com/ahmz1833/raasta/commit/8b99c4d7d4f34ef239f501253e9c71f4dd13335b))
- Update the bundled Raasta library (0.10.0) ([7dc12c1](https://github.com/ahmz1833/raasta/commit/7dc12c1dcb8767b6a43c51950735e72ffbb195d3))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.4.1...vscode-v0.5.0)

</details>

## [vscode-v0.4.1](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.4.1) — 2026-12-23

- Source mode: the selection highlight now covers all of the selected text in lines that mix Persian and English. Part of it was missing when word wrap was on.

<details>
<summary>Commit history</summary>

### Other changes

- describe the selection highlight fix ([c4dce0c](https://github.com/ahmz1833/raasta/commit/c4dce0c986c64450b51b6511a5333d8e5783d016))
- Update the bundled Raasta library (0.9.1) ([21b0897](https://github.com/ahmz1833/raasta/commit/21b08972cacd87157efe4563936a230cb47bdca4))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.4.0...vscode-v0.4.1)

</details>

## [vscode-v0.4.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.4.0) — 2026-12-23

- <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> no longer jump out of the text. They indent and unindent in source mode, including code blocks and lists inside quotes. Press <kbd>Esc</kbd> and then <kbd>Tab</kbd> to move to the toolbar.
- **Show Changes in Raasta** shows what changed in a Markdown or MDX file as a formatted page, with old and new text together or side by side. Use the button at the top of a text diff, or the one in Raasta to compare a file with its last commit.

<details>
<summary>Commit history</summary>

### Features

- show the changes in a file as formatted text ([90cc105](https://github.com/ahmz1833/raasta/commit/90cc105d858a79394488363fde01da6017d76b27))
- show the changes in a file as formatted text ([79ce9cd](https://github.com/ahmz1833/raasta/commit/79ce9cd87d836f4f39ad881eff2200ade53a17c7))

### Fixes

- say when changes can't be compared ([f19bacd](https://github.com/ahmz1833/raasta/commit/f19bacdf68a3a517b25ddacd60cdb6bdfc62efa4))
- keep Tab and Shift+Tab in the text in VS Code ([ee6ae0e](https://github.com/ahmz1833/raasta/commit/ee6ae0e77fb2c34388ef7507712cab32eb25c911))
- keep Tab and Shift+Tab in the text ([ece7bec](https://github.com/ahmz1833/raasta/commit/ece7beca5c637fa9763495c7cd8005a231de155a))

### Other changes

- use the editor's Persian terms ([b16f02b](https://github.com/ahmz1833/raasta/commit/b16f02bd3e812738af42749fb67509ca405f70ba))
- Update the bundled Raasta library (0.9.0) ([b7dd4a5](https://github.com/ahmz1833/raasta/commit/b7dd4a5f4df435d9eb76f4616f8aeccd592b6cdf))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.3.0...vscode-v0.4.0)

</details>

## [vscode-v0.3.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.3.0) — 2026-12-23

- Raasta Preview shows a Markdown or MDX file as a formatted page, without editing. Choose it in the editor menu at the top right of a tab, or run **Raasta: Open Preview**.

<details>
<summary>Commit history</summary>

### Features

- add a read-only Raasta Preview ([171c4c6](https://github.com/ahmz1833/raasta/commit/171c4c61ba13c0af766d38951d6ab73ef2e91f36))
- add a read-only Raasta Preview ([bd03715](https://github.com/ahmz1833/raasta/commit/bd0371580f3c83ba431535dba2910cdcf9a74c6e))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.2.0...vscode-v0.3.0)

</details>

## [vscode-v0.2.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.2.0) — 2026-12-23

- Zoom, line spacing, fonts and the side of the line numbers are settings. The first two and the last can also be changed under View options in the toolbar.
- Lines are closer together by default. Set `raasta.lineSpacing` to `1` for the previous spacing.
- Lines of tables, dividers and code blocks are visible in every theme. In themes with dark panel borders they had disappeared.
- Inline code has the code colors of the theme, as in VS Code's Markdown preview.

<details>
<summary>Commit history</summary>

### Features

- add settings for zoom, line spacing and fonts ([78cd22e](https://github.com/ahmz1833/raasta/commit/78cd22ef8d9a36de65c4717457d73353fca640b4))
- add settings for zoom, line spacing and fonts ([e6c22a8](https://github.com/ahmz1833/raasta/commit/e6c22a8b493c98b1974eb9859c22be332abe17f0))

### Fixes

- keep lines and inline code visible in every theme ([681d45d](https://github.com/ahmz1833/raasta/commit/681d45dca7e430386de4704b4d6b242fe17efd51))
- give inline code the theme's code colors ([89f6101](https://github.com/ahmz1833/raasta/commit/89f610123e71190059a5b9e32bd88cfe7ef28e6c))

### Other changes

- Update the bundled Raasta library (0.8.0) ([b9a51c9](https://github.com/ahmz1833/raasta/commit/b9a51c93e0209d4b9ff615622332868bafa1ade8))

[Full comparison](https://github.com/ahmz1833/raasta/compare/vscode-v0.1.0...vscode-v0.2.0)

</details>

## [vscode-v0.1.0](https://github.com/ahmz1833/raasta/releases/tag/vscode-v0.1.0) — 2026-12-23

First version.

- Edit Markdown and MDX visually, as source or in both side by side.
- Every paragraph, list item and table cell gets its own direction, and the caret moves predictably through mixed Persian and English text.
- Undo, save, auto save and changes from outside work as in VS Code's own editor. Only the text you change is written, and line endings stay as they are.
- Colors follow the VS Code theme, including the colors of code and both high contrast themes.
- Pasted and dropped images are saved next to the document.
- The interface is available in English and Persian.

<details>
<summary>Commit history</summary>

### Features

- add the VS Code extension ([cc1e8d3](https://github.com/ahmz1833/raasta/commit/cc1e8d3d037e01747dbc4dda7090a22866822290))
- add the VS Code extension ([d94b950](https://github.com/ahmz1833/raasta/commit/d94b9509cbe0b44fabfbcd72cf601651612fe539))

### Other changes

- package, test and publish the extension ([296e608](https://github.com/ahmz1833/raasta/commit/296e6086d9e7122449ccfcb9b9011eb97bcb4cd6))
- version the extension apart from the library ([1b705d6](https://github.com/ahmz1833/raasta/commit/1b705d630b69894de40456228efd9537283db5b1))

</details>
