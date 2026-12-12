# Changelog

## Unreleased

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

Download the package bundle below and follow INSTALL.md. The packages have not been published to npm.
