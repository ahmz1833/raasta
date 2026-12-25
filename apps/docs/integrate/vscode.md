# VS Code webviews and CSP

Raasta runs in a VS Code webview and under a strict Content Security Policy. This page is for building your own extension. To edit files in VS Code, install the [Raasta extension](/guide/vscode), which is also a [complete example](https://github.com/ahmz1833/raasta/tree/main/apps/vscode).

## In a webview

```ts
import { applyTheme, createEditor, themeFromCssVariables, VSCODE_THEME } from "@raasta/editor";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();
const isDark = () => document.body.classList.contains("vscode-dark");

const editor = createEditor(document.getElementById("root")!, {
  format: "md",
  theme: isDark() ? "dark" : "light",
  styleNonce: document.querySelector<HTMLMetaElement>('meta[name="style-nonce"]')?.content,
  onChange: (value) => vscode.postMessage({ type: "edit", value }),
  onOpenLink: (href) => vscode.postMessage({ type: "openLink", href }),
});

applyTheme(editor.root, themeFromCssVariables(VSCODE_THEME));
```

This expects your extension to write the nonce into a `<meta name="style-nonce">` tag. `VSCODE_THEME` maps VS Code's colors onto Raasta's, so the editor follows the user's theme.

When the file changes outside the editor, load it without marking it as edited:

```ts
window.addEventListener("message", (event) => {
  if (event.data.type === "externalEdit") editor.setValue(event.data.text, { markClean: true });
});
```

VS Code already records every edit of the document. To make it own undo as well, pass `history` and apply the result with `revealChange`, which moves the caret to the change:

```ts
createEditor(document.getElementById("root")!, {
  history: {
    undo: () => vscode.postMessage({ type: "undo" }),
    redo: () => vscode.postMessage({ type: "redo" }),
  },
});

editor.setValue(textAfterUndo, { markClean: true, revealChange: true });
```

VS Code's own find box opens in a webview when its panel has `enableFindWidget: true`, and it cannot replace. Use only one of the two: leave that option out, or set `features.findReplace` to `false`.

In the extension, check an address before opening it. It comes from the document.

## Content Security Policy

| Directive             | Why                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `style-src 'nonce-…'` | Pass the same nonce as `styleNonce`. It is used for Mermaid diagrams, for source mode, and in browsers without constructable stylesheets |
| `font-src`            | Math fonts. Allow the place your bundler puts them                                                                                       |
| `img-src`             | Wherever your images are stored                                                                                                          |

Raasta never runs code from a document.

## Math fonts

The fonts come with the package, and nothing is fetched from another server. If your bundler can't serve them, copy KaTeX's `dist/fonts` folder and point `katexFontsUrl` to it. `katexFontsUrl: false` leaves them out.

## Other apps' colors

`themeFromCssVariables` works with any set of CSS variables:

```ts
import { applyTheme, themeFromCssVariables } from "@raasta/editor";

applyTheme(editor.root, themeFromCssVariables({ bg: "--app-background", fg: "--app-text" }));
```
