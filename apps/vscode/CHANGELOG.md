# Changelog

## Unreleased

- Zoom, line spacing, fonts and the side of the line numbers are settings. The first two and the last can also be changed under View options in the toolbar.
- Lines are closer together by default. Set `raasta.lineSpacing` to `1` for the previous spacing.
- Lines of tables, dividers and code blocks are visible in every theme. In themes with dark panel borders they had disappeared.
- Inline code has the code colors of the theme, as in VS Code's Markdown preview.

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
