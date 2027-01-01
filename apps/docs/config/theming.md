# Themes and CSS

## Light and dark

`theme` is `"auto"` by default and follows the system. If your site has its own switch, set `"light"` or `"dark"` and update it when the switch changes:

```ts
editor.updateOptions({ theme: "dark" });
```

## Colors and fonts

Set CSS variables on `.rst-editor`:

```css
.rst-editor {
  --rst-accent: #0b7285;
  --rst-radius: 10px;
  --rst-font-sans: "Vazirmatn", system-ui, sans-serif;
}
```

Set them on `.rst-editor` itself. Values on a parent element have no effect, because the editor defines its own defaults. A color you set this way applies to both themes, so use `.rst-editor[data-theme="dark"]` for dark-only values.

Raasta does not download fonts. Load the ones you name in your own page.

| Variable                                         | Used for                            |
| ------------------------------------------------ | ----------------------------------- |
| `--rst-bg`, `--rst-fg`                           | Background and text                 |
| `--rst-fg-muted`                                 | Secondary text                      |
| `--rst-surface`, `--rst-surface-2`               | Toolbar, menus and hover states     |
| `--rst-bar-bg`                                   | Toolbar and status bar only         |
| `--rst-gutter-bg`                                | Line numbers only                   |
| `--rst-border`                                   | Borders                             |
| `--rst-accent`, `--rst-accent-fg`                | Active items, and text on them      |
| `--rst-danger`, `--rst-warning`, `--rst-success` | Status colors                       |
| `--rst-selection`                                | Selected text                       |
| `--rst-code-bg`                                  | Code background                     |
| `--rst-invisible`                                | Marks for invisible characters      |
| `--rst-shadow`, `--rst-focus-ring`               | Shadows and focus outline           |
| `--rst-radius`                                   | Corner rounding                     |
| `--rst-font-sans`, `--rst-font-mono`             | Fonts                               |
| `--rst-font-size`, `--rst-line-height`           | Size and line height of the text    |
| `--rst-ui-font-size`                             | Size of toolbar and status bar text |
| `--rst-pad-inline`, `--rst-pad-block`            | Space around the text               |

## Fonts

`--rst-font-sans` and `--rst-font-mono` are the fonts of the whole editor, with its toolbar and menus. To change only the document, use the [`layout` options](/config/options#layout):

```ts
createEditor(host, { layout: { fontFamily: "Georgia", codeFontFamily: "'Fira Code'" } });
```

or the same in CSS, which also works for [pages without an editor](/integrate/renderer):

```css
.rst-editor {
  --rst-content-font: Georgia;
  --rst-content-font-mono: "Fira Code";
}
```

Your font is tried first, and letters it doesn't have come from the theme's font. That way a Latin font still leaves Persian text in Vazirmatn. Don't end the list with a generic name such as `serif`, because the browser may then use its own Persian font.

## Diagram style

Set `mermaidStyle` on the editor or preview to `default`, `classic`, `neo`, `redux` or `redux-color`. Each style follows the light or dark theme. Switching styles preserves the document and the diagram's flow direction. Each label gets its own reading direction.

```ts
editor.updateOptions({ mermaidStyle: "neo" });
```

## Code colors

Code colors are `--rst-syntax-keyword`, `--rst-syntax-string`, `--rst-syntax-comment`, `--rst-syntax-number`, `--rst-syntax-function`, `--rst-syntax-operator`, `--rst-syntax-variable`, `--rst-syntax-punctuation`, `--rst-syntax-regexp`, `--rst-syntax-type` and `--rst-syntax-property`.

Set sizes such as height and column width with the [`layout` options](/config/options#layout), not with CSS.

## Your site's CSS

All Raasta styles are in the CSS layer `raasta`, so any rule of yours outside a layer wins. That makes overrides easy, but a global reset such as `h1 { margin: 0 }` also reaches into the editor. Put resets in a lower layer:

```css
@layer reset, raasta;

@layer reset {
  h1,
  h2,
  p,
  ul {
    margin: 0;
  }
}
```

## Load the CSS yourself

By default the editor adds its stylesheet to the page. To bundle it instead:

```ts
import "@raasta/editor/style.css";

createEditor(host, { injectStyles: false });
```

Inside a shadow root, the default already works: the styles go into the shadow root that contains the editor.
