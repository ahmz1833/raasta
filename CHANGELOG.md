# Changelog

## Unreleased

- Ctrl+← and Ctrl+→ (Option on macOS) always move the way they point in visual mode, also through mixed Persian and English text, inline code and links. Before, the caret could jump back and forth. With Shift, the selection follows the same path. In both modes it also follows the rows of a wrapped paragraph, also when a long word is broken between two rows.
- ← and → go through a wrapped paragraph row by row, in visual and source mode. Before, English text that wrapped inside Persian text sent the caret down to its last row and back up.
- Visual mode: when a row ends with inline code and the direction changes there, typing at the start of the next row no longer continues the code.
- Visual mode: the caret is drawn next to the right word at the start of a wrapped row of English inside Persian text.
- Symbols attached to a word of the other direction stay on their side of it, in every mode and in the preview: `<div`, `div>`, `C++` and `*.example.com` in Persian text, `#سلام` in English text. Brackets, quotes and sentence punctuation work as before.
- Split mode: a link to a heading of the same document, such as `#install`, now scrolls to that heading when clicked in the preview. Before, nothing happened.

## [1.0.1](https://github.com/ahmz1833/raasta/compare/v1.0.0...v1.0.1) (2027-01-01)


### Features

* **editor:** add Mermaid styles, fix bidirectional labels and unify code highlighting ([#93](https://github.com/ahmz1833/raasta/issues/93)) ([17f4577](https://github.com/ahmz1833/raasta/commit/17f457748bd1ad0f38e6907750199c621a0d8323))
* **editor:** share interactive outlines across visual mode and VS Code previews ([#90](https://github.com/ahmz1833/raasta/issues/90)) ([2e0894b](https://github.com/ahmz1833/raasta/commit/2e0894b4f8dbd20a1578d8e910132e009f6f31ec))
* **vscode:** configure unchanged diff context and expand or collapse all sections ([#88](https://github.com/ahmz1833/raasta/issues/88)) ([2ab7ef3](https://github.com/ahmz1833/raasta/commit/2ab7ef365cf93d9d27cbd2fec87aab8f5bc901f8))


### Fixes

* **core:** preserve implicit reference links on paste ([#80](https://github.com/ahmz1833/raasta/issues/80)) ([f76ad64](https://github.com/ahmz1833/raasta/commit/f76ad64fa2795f572c896dd8b07f348e87ff7fa8))
* **editor:** preserve reference links pasted into the source and visual editors ([#84](https://github.com/ahmz1833/raasta/issues/84)) ([d023454](https://github.com/ahmz1833/raasta/commit/d023454edbec26f703c9b2021b628662dafd8e39))
* **renderer:** target table rows, improve diff contrast, and add overview markers ([#89](https://github.com/ahmz1833/raasta/issues/89)) ([f3e41b9](https://github.com/ahmz1833/raasta/commit/f3e41b926e43d722412e06ee03e3a5c38fd9e9ee))

## [1.0.0](https://github.com/ahmz1833/raasta/compare/v0.10.0...v1.0.0) (2026-12-31)


### Fixes

* **bidi:** follow the rows of wrapped text and scan symbols in linear time ([3b3e2d6](https://github.com/ahmz1833/raasta/commit/3b3e2d6988c9b60fb80c600ce7fe582852c78985))
* **bidi:** get past a word that is broken between two rows ([76cbfd1](https://github.com/ahmz1833/raasta/commit/76cbfd1d73f2ef27e667ed60c726c5c7af60a528))
* **bidi:** keep the word after a number broken between two rows ([501d42e](https://github.com/ahmz1833/raasta/commit/501d42e5f9585bc74993d91ee12cf318eac68997))
* **bidi:** keep typing and selecting right at the end of a row ([75f57d7](https://github.com/ahmz1833/raasta/commit/75f57d7b12c90660c72aacb71127e13abef1be3d))
* **bidi:** move by word in one direction and keep attached symbols in place ([4598903](https://github.com/ahmz1833/raasta/commit/45989037f1a5c88d5f38417e7efb832bac2f1226))
* **bidi:** move by word in one direction and keep attached symbols in place ([0794485](https://github.com/ahmz1833/raasta/commit/07944859e2eaea2c52fc9b64ea2dd7e35ef509b2))
* **bidi:** move the caret row by row through wrapped mixed text ([f9bf2b8](https://github.com/ahmz1833/raasta/commit/f9bf2b89fdfb9113a4e962b77699231eee2997dd))
* **bidi:** move the caret row by row through wrapped mixed text ([b72aa12](https://github.com/ahmz1833/raasta/commit/b72aa129af65df8058fe119c24833422f35fdb73))
* **bidi:** select by word along the path of Ctrl+arrows ([6304935](https://github.com/ahmz1833/raasta/commit/6304935fe5596c7b8b95f2239c8b30bb447792a5))
* **bidi:** select by word along the path of Ctrl+arrows ([b86fbfc](https://github.com/ahmz1833/raasta/commit/b86fbfcfe90d7786e86fb79c8398b3f0464e0694))
* **bidi:** stop beside every word at the end of a row ([28417a1](https://github.com/ahmz1833/raasta/commit/28417a11b5496eb6a4e0f0f62c7afdcb25fce03c))
* scroll to the heading of a link in the preview, in the same file and in other files ([93d23e5](https://github.com/ahmz1833/raasta/commit/93d23e568abfda46aa7e0f18a82339bc57fac195))
* scroll to the heading of a link in the preview, in the same file and in other files ([548e6d1](https://github.com/ahmz1833/raasta/commit/548e6d1703b2948ddd3e761c23291dcf7682c0fd))
* scroll to the heading of a link in the preview, in the same file and in other files ([c31fd96](https://github.com/ahmz1833/raasta/commit/c31fd965237126fd92d0d9b29460d93f06478b7d))

## [v0.10.0](https://github.com/ahmz1833/raasta/releases/tag/v0.10.0) — 2026-12-25

- Find and replace: a new box that works in visual, source and split mode, with match case, whole word, regular expressions and replace all. Open it with Ctrl+F or Ctrl+H, or with `editor.openFind()`. Persian and Arabic forms of ی and ک match each other.
- An app with its own find box can turn this one off with `features.findReplace: false`. Ctrl+F then goes to the browser or the app.
- Source mode: a selection within the current line is now visible in themes where that line has a solid background color.
- Theming: `--rst-bar-bg` colors the toolbar and status bar, and `--rst-gutter-bg` the line numbers. Without them, both use `--rst-surface` as before. `VSCODE_THEME` sets them to VS Code's editor and line number backgrounds.

<details>
<summary>Commit history</summary>

### Features

- find and replace box for every mode ([e62a9d8](https://github.com/ahmz1833/raasta/commit/e62a9d8110c32802fa29e994a8ff6bf959254cf8))
- find and replace box for every mode ([97c46bf](https://github.com/ahmz1833/raasta/commit/97c46bf87c84755cf9809ed2f8eb283a9c88cc66))

### Fixes

- escape selected text when it fills a pattern search ([3cc7524](https://github.com/ahmz1833/raasta/commit/3cc7524b7c6f2012e904bf83bb3d10a8ad39746b))
- keep replaced line breaks out of headings and mark capped counts ([caec75d](https://github.com/ahmz1833/raasta/commit/caec75d2034493a20628598111dd7854acbcbee9))
- match the bars and line numbers to the VS Code theme ([a0c3472](https://github.com/ahmz1833/raasta/commit/a0c3472a8dc2bc7c79de25ae9e8f2be52896810a))
- show the selection on a line with a solid background ([fbee8b3](https://github.com/ahmz1833/raasta/commit/fbee8b34d304f50256a4d9a4c8bf95869014d230))
- give the bars and line numbers their own VS Code colors ([9aa9f99](https://github.com/ahmz1833/raasta/commit/9aa9f99015ed7806bb69111d402c9655f2702bd2))
- show the selection on a line with a solid background ([138e7ac](https://github.com/ahmz1833/raasta/commit/138e7ac21d6575398347caad125ffc82c1d16630))
- show the GPL-3.0 licence on the share image ([43ffc2a](https://github.com/ahmz1833/raasta/commit/43ffc2adfec49ed3b33e3c69741f3d910bda99f5))
- show the GPL-3.0 licence on the share image ([5236813](https://github.com/ahmz1833/raasta/commit/5236813a8baee55b4e3ca24853edf3db47d82ca4))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.9.1...v0.10.0)

</details>

## [v0.9.1](https://github.com/ahmz1833/raasta/releases/tag/v0.9.1) — 2026-12-23

- Source mode: the selection highlight now covers all of the selected text in lines that mix Persian and English. Part of it was missing when word wrap was on.

<details>
<summary>Commit history</summary>

### Fixes

- highlight all of a mixed-direction selection in wrapped lines ([511c87e](https://github.com/ahmz1833/raasta/commit/511c87e6035bb09b69b37146046b81a32adf215e))
- highlight all of a mixed-direction selection in wrapped lines ([79a8d69](https://github.com/ahmz1833/raasta/commit/79a8d69d7e4150dd3a51f599fb4aeb105cb35fab))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.9.0...v0.9.1)

</details>

## [v0.9.0](https://github.com/ahmz1833/raasta/releases/tag/v0.9.0) — 2026-12-23

- Changes between two documents: `createDiff` shows them as formatted text, on one page or side by side, and `renderDiffToHtml` does the same without a browser. Removed words never disturb the order of mixed Persian and English text.
- Tab key: with `features.tabIndents`, Tab stays in the text instead of moving to the next control on the page. It is off by default.

<details>
<summary>Commit history</summary>

### Features

- show the changes between two documents ([f2a2a16](https://github.com/ahmz1833/raasta/commit/f2a2a161e29ffaef64d380488f580fb4dd58d459))
- start marked changes with a word and add a changelog entry ([a543722](https://github.com/ahmz1833/raasta/commit/a543722c64b62b2b87c265eb2826437cbffb2ce2))
- add a toolbar and clearer marks to the diff view ([6f1c402](https://github.com/ahmz1833/raasta/commit/6f1c40290b31e9bbd1e43ce69943305c7850bf21))
- add a view of the changes between two documents ([845a7e5](https://github.com/ahmz1833/raasta/commit/845a7e51ece05d3b7bf9e87e9fe98e57e31218f9))
- keep Tab in the text with features.tabIndents ([9917b3a](https://github.com/ahmz1833/raasta/commit/9917b3a55d0589613762cf9a31be2538ce980928))

### Fixes

- word marks in long changes, and other diff review points ([4e45421](https://github.com/ahmz1833/raasta/commit/4e454213077aec522fc97aaaf4c85386f944a5b2))
- keep Tab and Shift+Tab in the text in VS Code ([ee6ae0e](https://github.com/ahmz1833/raasta/commit/ee6ae0e77fb2c34388ef7507712cab32eb25c911))

### Other changes

- describe the Tab key option ([086856a](https://github.com/ahmz1833/raasta/commit/086856a0cc601db641ae3f2dee2b183fb91d68d8))
- document the diff view ([d6271e9](https://github.com/ahmz1833/raasta/commit/d6271e9715d295af2b7c5ef464a91a88f5a06585))
- document text size and line spacing variables ([d08c078](https://github.com/ahmz1833/raasta/commit/d08c078799de4ed6d32c6fd06cb4cbc18cb9bc56))
- add Persian documentation ([fe77b0b](https://github.com/ahmz1833/raasta/commit/fe77b0b0872ef9169de50025ed3b79727e5b00f1))
- add Persian documentation ([ef22035](https://github.com/ahmz1833/raasta/commit/ef22035b0ee3585b87e0b5f1c7642b4317904a2f))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.8.0...v0.9.0)

</details>

## [v0.8.0](https://github.com/ahmz1833/raasta/releases/tag/v0.8.0) — 2026-12-23

- Zoom and line spacing: change them in the toolbar's **View options** menu, now available in every mode, or with the `layout.zoom` and `layout.lineSpacing` options. A new `layoutChange` event lets a host save the choice.
- Document fonts: `layout.fontFamily` and `layout.codeFontFamily` change the text and code without changing the toolbar. Letters missing from the chosen font still come from the theme's font.

<details>
<summary>Commit history</summary>

### Features

- add zoom, line spacing and document fonts ([de49722](https://github.com/ahmz1833/raasta/commit/de4972233ce4a3679cc68acaa230f33a66826d53))
- add zoom, line spacing and document fonts ([6b47d02](https://github.com/ahmz1833/raasta/commit/6b47d02092351988efa55ba8977b93666891a972))

### Other changes

- describe zoom, line spacing and document fonts ([ffa5175](https://github.com/ahmz1833/raasta/commit/ffa5175f7281eb09ad12055b4e29404fb8caba87))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.7.0...v0.8.0)

</details>

## [v0.7.0](https://github.com/ahmz1833/raasta/releases/tag/v0.7.0) — 2026-12-23

- A host can own undo and redo with the new `history` option, and `setValue(text, { revealChange: true })` moves the caret to what changed.
- The caret stays in place in visual mode when the host changes the paragraph it is in.
- Switching modes no longer scrolls the page around the editor.
- `VSCODE_THEME` also covers focus, shadows, borders and line highlighting.

<details>
<summary>Commit history</summary>

### Features

- map focus, shadows, borders and line highlight to VS Code themes ([24b0a01](https://github.com/ahmz1833/raasta/commit/24b0a01e6d2f65348554cc47bf04ab38966950da))
- let the host own undo history ([12b4a6d](https://github.com/ahmz1833/raasta/commit/12b4a6dbd159d7d2a76f353fee703abcd2cef2d1))
- let setValue move the caret to the change ([bb537f5](https://github.com/ahmz1833/raasta/commit/bb537f56a35c737a1ace8573e2b120747079d1c2))

### Fixes

- keep lines visible in VS Code themes with dark panel borders ([0da927b](https://github.com/ahmz1833/raasta/commit/0da927bd18075a891c8bfc0ceca2a6be0808f09c))
- keep the caret in place when the host changes its paragraph ([aaa55f1](https://github.com/ahmz1833/raasta/commit/aaa55f1891b535e26562099864e9a771f1def717))
- keep the host page still when switching modes ([4c4045d](https://github.com/ahmz1833/raasta/commit/4c4045d280ebf179b8075f4e23c2d153441f74d4))
- keep the host page still when switching modes ([a60ef0a](https://github.com/ahmz1833/raasta/commit/a60ef0a6c0673e167e284f9d155c3f1a768834b4))
- open the Lab settings panel in Persian (#18) ([7c69311](https://github.com/ahmz1833/raasta/commit/7c693112cb6c5bdd9581036003ec48ae17b3ed6b))

### Other changes

- present the released VS Code extension ([0675666](https://github.com/ahmz1833/raasta/commit/067566604155fae9cc11e3c0998bc8ffb70e1675))
- present the released VS Code extension ([c1bf783](https://github.com/ahmz1833/raasta/commit/c1bf78370521c97909db504e3b8485d2b571e984))
- describe host-owned undo and revealChange ([3ed1b74](https://github.com/ahmz1833/raasta/commit/3ed1b7488c999527c6a71923cf5f5a9fb26db726))
- move to raastaeditor.ir ([2dec583](https://github.com/ahmz1833/raasta/commit/2dec5832652f2773921ecbc92cac4816de490f13))
- move to raastaeditor.ir ([89bf0c6](https://github.com/ahmz1833/raasta/commit/89bf0c684b3cfdd201487f0ece75871ff90909b5))
- add the documentation site ([f733764](https://github.com/ahmz1833/raasta/commit/f733764478af432a988cfd5c8ac395c859913eb9))
- add the documentation site ([5af607f](https://github.com/ahmz1833/raasta/commit/5af607f06369fa6c466737a8093a7ac86c09f95c))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.6.2...v0.7.0)

</details>

## [v0.6.2](https://github.com/ahmz1833/raasta/releases/tag/v0.6.2) — 2026-12-23

- Browser extensions that force a text direction no longer override the direction of each paragraph, list item, table cell, code block and source line. Extensions that rewrite paragraphs in the visual editor no longer cause an endless loop or move the caret while you type.

<details>
<summary>Commit history</summary>

### Fixes

- keep block directions when a browser extension forces one (#16) ([5a715f0](https://github.com/ahmz1833/raasta/commit/5a715f0609e93316889f6877b332666a3de62dc5))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.6.1...v0.6.2)

</details>

## [v0.6.1](https://github.com/ahmz1833/raasta/releases/tag/v0.6.1) — 2026-12-22

- Mermaid is updated from 12 to 13, which gives diagrams a new default look in light and dark themes.
- In visual editing, the caret's direction arrow shows again right after text is entered through an input method (IME). It stayed hidden until the caret moved.

<details>
<summary>Commit history</summary>

### Other changes

- update mermaid to 13 and the development dependencies (#15) ([064c60c](https://github.com/ahmz1833/raasta/commit/064c60c210a86f6fdf1a805c29926fe13a227cc3))
- show the mixed-text caret in the README and on the site (#14) ([c316cce](https://github.com/ahmz1833/raasta/commit/c316cce278072211b9e05c223801197565e593c2))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.6.0...v0.6.1)

</details>

## [v0.6.0](https://github.com/ahmz1833/raasta/releases/tag/v0.6.0) — 2026-12-22

- In mixed right-to-left and left-to-right text, the caret's arrow now points the way typed text grows on both sides of an embedded word. It was reversed after the word.
- **Home**, **End**, arrow keys and Shift selection now work when a line starts or ends with text in the other direction. The caret can sit at the paragraph's own edge, outside that text. Text typed there next to bold, code or a link is unformatted.
- Holding an arrow key no longer moves the caret back and forth between lines of different directions, or sticks on empty lines in source mode. A new key press still goes back.
- **Ctrl+Left/Right** (Option on macOS) follow the same rules between lines, and **Cmd+Left/Right** on macOS go to the visual sides of the line. Clicking the margin beyond opposite-direction text goes to the paragraph's edge.
- `@raasta/core` exports `paragraphEdgeStop` and the `ParagraphEdge` type. Each `VisualCaretStop` has a new `edge` field.

<details>
<summary>Commit history</summary>

### Features

- extend paragraph-edge navigation to words, clicks and macOS (#13) ([d449c2b](https://github.com/ahmz1833/raasta/commit/d449c2ba352a2a3fddab600b2905f075c40db9ef))

### Fixes

- correct seam arrows and stop caret loops at paragraph edges (#12) ([ac64fcf](https://github.com/ahmz1833/raasta/commit/ac64fcf5f330d3dffc10075b5552ee4e88ff654a))

### Other changes

- describe the bidi caret changes for the next release ([6322375](https://github.com/ahmz1833/raasta/commit/63223754d6571db438b51a07ddd6a0ea062fcebf))
- bump the production-dependencies group with 4 updates (#9) ([fba3a3e](https://github.com/ahmz1833/raasta/commit/fba3a3e451a091700e39fdcffcc44b235db5d51b))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.5.1...v0.6.0)

</details>

## [v0.5.1](https://github.com/ahmz1833/raasta/releases/tag/v0.5.1) — 2026-12-20

### Fixes

- align caret overlay under RTL scrollbars/scroll and prevent edge deletion/click jumps (#8) ([ab09150](https://github.com/ahmz1833/raasta/commit/ab09150fcc290d90bedcd23350170b76ddd7e177))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.5.0...v0.5.1)

## [v0.5.0](https://github.com/ahmz1833/raasta/releases/tag/v0.5.0) — 2026-12-20

### Features

- visual caret motion, two-step seam stops, and directional caret flags (#7) ([f113269](https://github.com/ahmz1833/raasta/commit/f113269d9cb1f22a319db9147dc348dc52f4361b))

### Other changes

- show bilingual editing and keyboard shortcuts in the README (#6) ([6dbc63b](https://github.com/ahmz1833/raasta/commit/6dbc63b00588a4e0a6b88bcd8a0056e4bf34f6b1))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.4.1...v0.5.0)

## [v0.4.1](https://github.com/ahmz1833/raasta/releases/tag/v0.4.1) — 2026-12-15

- Install the editor, React bindings or standalone renderer from npm. Each package includes a usage guide. GitHub Releases and npm share the same verified archives.

<details>
<summary>Commit history</summary>

### Other changes

- publish verified Raasta archives to npm from GitHub Actions (#5) ([bac2e27](https://github.com/ahmz1833/raasta/commit/bac2e279330f081929dc681a0b25d38abe22b468))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.4.0...v0.4.1)

</details>

## [v0.4.0](https://github.com/ahmz1833/raasta/releases/tag/v0.4.0) — 2026-12-12

### Features

- reveal block editors on focus and improve code previews ([73f6161](https://github.com/ahmz1833/raasta/commit/73f61610b236de8645e17d363421dcee7ac88bcf))
- reveal block editors on focus and improve code previews ([e14aad4](https://github.com/ahmz1833/raasta/commit/e14aad429342c17a521c83e7a4be5f989c68c03f))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.3.0...v0.4.0)

## [v0.3.0](https://github.com/ahmz1833/raasta/releases/tag/v0.3.0) — 2026-12-12

- Enable `features.justifyParagraphs` for justified paragraphs in visual editing and split preview. Standalone renderers accept `justifyParagraphs`. Both default to off.
- The toolbar now moves complete commands into the overflow menu. Mode buttons use labeled icons and a high-contrast active state. Image, link and component dialogs have clearer actions and respect reduced motion.
- RTL tables put the first column on the right in visual editing and preview. Wide preview tables have a visible scroll control, and foldable callouts show their open or closed state.
- Adjacent inline JSX shortcuts stay in visual order when moving the source caret across mixed-direction text.
- Split view keeps both panes together at the start and end of the document, including when tables make the preview taller.
- Large split documents reflow on divider release. The Lab skips hidden previews and reuses diagnostics while typing.

- Editors now start in English with an LTR layout. Automatic line numbers start on the left for empty documents and follow the direction of the document's prose. Set `locale: "fa"` to retain the previous Persian defaults or `contentLanguage: "fa"` for Persian editing with English controls.
- In source mode, consecutive Markdown heading markers stay aligned with their selection highlights in RTL text, including when using programming fonts with ligatures.
- Fenced code now uses the same language registry in visual editing, source and preview. Python, Bash and the other languages in the picker have syntax colors for light and dark themes.
- Typing a backtick on selected text creates inline code. Opening brackets and quotes wrap selected text, including after Select All. One undo restores the original content.

<details>
<summary>Commit history</summary>

### Features

- add paragraph justification and improve BiDi editing and split view ([44cd0d3](https://github.com/ahmz1833/raasta/commit/44cd0d3472cff65f6ccc3494e10503347e6409a5))
- add paragraph justification and improve RTL tables and callouts ([1558a06](https://github.com/ahmz1833/raasta/commit/1558a06dbeeb4b3dafc32324ead33c0713d9d6df))

### Fixes

- preserve focus across toolbar resizing and keep node dialogs usable ([c1dbe53](https://github.com/ahmz1833/raasta/commit/c1dbe5324d1a14cb4d30fd34aef306aa8aca8d5f))
- fit complete toolbar actions and improve insertion dialogs ([e84d399](https://github.com/ahmz1833/raasta/commit/e84d3992abd7b401ee136fe56e2a63a5a82f1f4d))
- keep adjacent JSX shortcuts in visual order in RTL text ([9df7677](https://github.com/ahmz1833/raasta/commit/9df76771eb0fef09a0e81791f3a50eeffc726b01))
- highlight fenced code and wrap text selections without data loss ([37079a2](https://github.com/ahmz1833/raasta/commit/37079a2639ac91ba43a2ca93dbbb3943f3fe338d))
- align repeated Markdown hashes with RTL text selections ([9d01b60](https://github.com/ahmz1833/raasta/commit/9d01b6093d43d2ec28e098155bc238c078fb4558))
- default to English LTR layout and keep line numbers on automatic direction ([366ad7d](https://github.com/ahmz1833/raasta/commit/366ad7dd61c1e2e55268f6f15b445c70e6891066))

### Other changes

- verify scroll geometry reuse and invalidation ([ff5bca8](https://github.com/ahmz1833/raasta/commit/ff5bca829be986cb48a63e79b2e708977267dd2b))
- reduce split view work and synchronize document boundaries ([ddcb559](https://github.com/ahmz1833/raasta/commit/ddcb559a56aa4f694cec8ea245d2293f3a6f990a))

[Full comparison](https://github.com/ahmz1833/raasta/compare/v0.2.0...v0.3.0)

</details>

## [v0.2.0](https://github.com/ahmz1833/raasta/releases/tag/v0.2.0) — 2026-12-12

Raasta's first public release ships six ESM packages for editing and rendering Markdown and MDX.

### Editing

- Write in WYSIWYG, source, or split mode. Double-click preview text or select it to reveal the corresponding line in the source editor.
- Set line numbers to Auto, Left, or Right. Auto follows the document's prose. Monospace, word wrap and active-line highlighting default to on and can each be disabled.
- Set the document language independently of the interface. Persian paste normalization defaults to off for other languages.
- The toolbar, overflow menu and floating menu show the active direction and whether it was forced. Use Ctrl+Shift+D to cycle text direction or Shift+Space to type a zero-width non-joiner.
- Preview KaTeX and Mermaid, edit tables and tasks, and register trusted components and asset adapters.

### Fixes and compatibility

- Automatic direction switches to RTL above 30% RTL prose letters. Inline code, math and URLs do not affect the count.
- Native bullets and numbered markers remain visible under common CSS resets. Nested items follow their own labels.
- Long inline code wraps in narrow editors and previews. Fenced code remains independently scrollable.
- Paste normalization preserves link destinations, including a paste at the edge of a URL.
- Raasta is licensed under GPL-3.0-only. Original notices are included in the distribution.

### Install

For v0.2.0, use the [GitHub package bundle](https://github.com/ahmz1833/raasta/releases/tag/v0.2.0) and its INSTALL.md. npm distribution began with v0.4.0.

<details>
<summary>Commit history</summary>

### Features

- separate document and interface languages and enable source monospace by default ([c155296](https://github.com/ahmz1833/raasta/commit/c1552961e8253ceb31679e9e6968e78238dd7a5e))
- place line numbers automatically or pin them on either side ([7de2037](https://github.com/ahmz1833/raasta/commit/7de20375619701028ac930c528521ba603e7d82d))
- reveal the matching source line when selecting or double-clicking preview text ([09e033a](https://github.com/ahmz1833/raasta/commit/09e033a25da4cfd64a8d748af78df51a06db25ea))
- fix checkbox toggle, spacing & alignment, Arabic link paste, \>50% BiDi, RLM/LRM toggleDir, and Mermaid preview ([20c3ae6](https://github.com/ahmz1833/raasta/commit/20c3ae6fbac9cec08a261460ed63be4930b09c7d))
- wire Mermaid preview, \>50% BiDi, editorial spacing, source options menu, and focus-ring fixes ([ca815cb](https://github.com/ahmz1833/raasta/commit/ca815cb01af7a2ed1252cad2692e30e28742fb2f))
- fix host CSS cascade, add source/mermaid toggles, Mermaid fixture, and root README ([8f79923](https://github.com/ahmz1833/raasta/commit/8f79923234d3b24f3c165bf5c7f0ce9e950f251c))
- add live view toggles, dark cursor fix, mermaid command, and tri-state RLM/LRM toggleDir ([6787093](https://github.com/ahmz1833/raasta/commit/6787093806135372e5474151d5e9ecf47063f3ce))
- add \>50% BiDi majority, LRM/RLM helpers, URL normalization fix, and lazy Mermaid engine ([dba2e13](https://github.com/ahmz1833/raasta/commit/dba2e13946321a42602a7919dcf7f01cbaf5e60e))
- add bilingual landing page, public Lab playground, and Pages deploy ([0302369](https://github.com/ahmz1833/raasta/commit/0302369b011d12639c05ed392e46bd0f2a289161))
- route link activation in both engines through the onOpenLink hook ([07c18de](https://github.com/ahmz1833/raasta/commit/07c18de6cae31c39236d988fc6215adbafc04fa2))
- editor shell, Web Component and React wrapper ([446800d](https://github.com/ahmz1833/raasta/commit/446800d2409e54d9b9596f1df4d2bc88ba9bd3a3))
- sanitized MDX renderer with KaTeX and scroll-sync lines ([f66ef03](https://github.com/ahmz1833/raasta/commit/f66ef035713dd73b101f541494c992d5c919c4cc))
- ProseMirror engine with block-preserving round-trip ([8c492ff](https://github.com/ahmz1833/raasta/commit/8c492ffe5588149751f55c9ef5e8014c3b396558))
- CodeMirror 6 source engine with BiDi line direction ([351044f](https://github.com/ahmz1833/raasta/commit/351044f65487a46a13e54f2d65533bca117b311c))
- MDX/Markdown pipeline, presets, Persian and BiDi utilities ([300e7df](https://github.com/ahmz1833/raasta/commit/300e7dfba8d23bb47ea6d8662f4bd811801bd038))

### Fixes

- keep wrapped code padding within the paragraph at phone widths ([44d3392](https://github.com/ahmz1833/raasta/commit/44d3392618a4dcaaee7ade010cedf0d8fb573684))
- follow selection direction in toolbar and floating icons and keep controls reachable ([019e938](https://github.com/ahmz1833/raasta/commit/019e9388dc9fae637aca13d0bf2bf05b5b9658c1))
- wrap long inline code without clipping prose in the visual editor and preview ([3946400](https://github.com/ahmz1833/raasta/commit/3946400bc3291271fda45557bc3414e3905fdf4a))
- use RTL above 30 percent of prose letters across all views ([e656d9b](https://github.com/ahmz1833/raasta/commit/e656d9b48b17f85b5a1bbe83efde5066135d60c4))
- restore bullets and numbering in embedded editors and previews ([a91510f](https://github.com/ahmz1833/raasta/commit/a91510f600476b9399a203e2976ae9ff5b3c4e75))
- count prose letters and preserve Markdown structure and URL boundaries ([2ed737d](https://github.com/ahmz1833/raasta/commit/2ed737df2a4143abd5c9114e3d43aa65de2e32ed))
- constrain popups, align mixed task lists and scope Mermaid DOM hooks ([745677f](https://github.com/ahmz1833/raasta/commit/745677fb7baad60ee3d65c7f5556a4e2be0a23b8))
- pass styleNonce in webview and enable Firefox WYSIWYG BiDi arrow E2E ([4806116](https://github.com/ahmz1833/raasta/commit/4806116ba075696e5ca2401b0dd7ea84c334f7c7))
- sanitize unsafe URLs, resolve image previews, avoid extra bracket escapes and honor CSP nonce ([6a8a639](https://github.com/ahmz1833/raasta/commit/6a8a639d326480077dc3c589c0f6f7cfb4d69729))
- immediate lint markers, RTL caret walk, exact drop rollback and CSP nonce ([7b0885b](https://github.com/ahmz1833/raasta/commit/7b0885b0da228c3be4757e4200225e83340d056e))
- isolate bare URLs as LTR, fix Firefox BiDi arrow stepping and Home/End sync ([2bb7bb7](https://github.com/ahmz1833/raasta/commit/2bb7bb714acc40ab12518bdaa31be0fb6d104ef4))
- preserve focus, fix image picker, optimize split preview, fix React races and CSP ([a2af2c7](https://github.com/ahmz1833/raasta/commit/a2af2c70a2882bff368c1e891d602a811b84176e))
- apply KaTeX inline styles via CSSOM for strict-CSP hosts ([02b97d9](https://github.com/ahmz1833/raasta/commit/02b97d9982039ddc547d28b07cdb27447aaff502))
- bundle KaTeX fonts locally instead of loading from jsDelivr ([ce8cbd1](https://github.com/ahmz1833/raasta/commit/ce8cbd1c1668239a3a3568cbf65f7b20a9decc11))

### Other changes

- automate synchronized SemVer, changelogs and verified GitHub release bundles ([e277d9b](https://github.com/ahmz1833/raasta/commit/e277d9b95109f675441ce57295add06d0f558214))
- align mixed task and caret fixtures with the new direction threshold ([ef19e86](https://github.com/ahmz1833/raasta/commit/ef19e861ccc84203dbc08df4fcb9f42c7e5fb0b8))
- adopt GPL-3.0-only and retain original copyright and font notices ([0ffd609](https://github.com/ahmz1833/raasta/commit/0ffd609af2ae34094e9719554d8052dac91e5d10))
- mark sample years and release dates as fictional and invalid for reference ([fde629e](https://github.com/ahmz1833/raasta/commit/fde629e0fa62ac84ca87f58149b0d42cf5fdee15))
- verify local installation and update bilingual examples and editing guidance ([11a9634](https://github.com/ahmz1833/raasta/commit/11a9634de4b7b5b41e43e83dc7deba3e054c4a9a))
- exercise direction, layout, Mermaid and view settings in production builds ([510a2cb](https://github.com/ahmz1833/raasta/commit/510a2cb789c72200fa4b6dfb2fadd7f97493e028))
- make direction controls visible in source and group localized labels ([d31b25d](https://github.com/ahmz1833/raasta/commit/d31b25d310c76aacf6e2f140d6b702e60dd87cac))
- align parser KaTeX with the renderer and declare build runtime ([ef1fc72](https://github.com/ahmz1833/raasta/commit/ef1fc724ed17190a11f70067bfaf4703d7a61033))
- bump GitHub Actions with changesets v2, upgrade to TS 6.0.3, add mermaid ([9573d43](https://github.com/ahmz1833/raasta/commit/9573d43d893b3a6011809d8108a73c29b668548d))
- bump the github-actions group across 1 directory with 8 updates ([ab0b075](https://github.com/ahmz1833/raasta/commit/ab0b075b8fdbf91b5a1fb6553259efcd252d479a))
- bump typescript from 5.9.3 to 7.0.2 ([9976c02](https://github.com/ahmz1833/raasta/commit/9976c02f984d2d4f29ce8eec47229d008c0de743))
- cover all repo .md/.mdx fixtures and task-list round-trips ([3a85d7d](https://github.com/ahmz1833/raasta/commit/3a85d7de66392b9305ac1f24b5d1532a4fd2c436))
- QA workbench, Persian/MDX torture fixtures and Playwright E2E suite ([cbce817](https://github.com/ahmz1833/raasta/commit/cbce817e14605f49f35c90075a07205ee2be547a))
- skip CSS entry points in attw and use git+https repository URLs ([f8141e6](https://github.com/ahmz1833/raasta/commit/f8141e6e0db013850e79d4880b34c3a620e3932f))
- point metadata at ahmz1833/raasta, gate npm publish, harden perf tests ([95ae7a5](https://github.com/ahmz1833/raasta/commit/95ae7a59b85e0a571aa31b42af0d570fa7024097))
- add CI, Changesets release, Pages deploy and repo health files ([99a72c6](https://github.com/ahmz1833/raasta/commit/99a72c6e657e5b0870afac77f16b348765b84fa9))
- scaffold pnpm monorepo and lock engineering contracts ([9e648e8](https://github.com/ahmz1833/raasta/commit/9e648e8c38342fd69b15eca954f0532edf2ea577))

</details>
