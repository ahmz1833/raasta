# Raasta integrations

Apply the [KaTeX setting](./INSTALL.md#configure-katex) in your app, then install the npm package used in your example. See the [editor options](../packages/core/src/types.ts) for the full TypeScript API.

## JavaScript and TypeScript

Run `npm install @raasta/editor` and add `<div id="editor"></div>` to your page. Mount the editor after that element exists.

```js
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor"), {
  mode: "split",
  value: localStorage.getItem("draft") ?? "# New article",
  onChange(value) {
    localStorage.setItem("draft", value);
  },
});
```

Read the current Markdown or MDX with `editor.getValue()`. To change modes, call `const result = editor.setMode("wysiwyg")`. When `result.ok` is false, display `result.diagnostics` and let the author fix the source. Call `editor.destroy()` when removing the host.

## Web Component (`<raasta-editor>`)

Run `npm install @raasta/editor`. Importing `@raasta/editor/element` in the browser registers the form-associated custom element. The example assumes a bundler or an import map.

```html
<script type="module">
  import "@raasta/editor/element";
</script>

<form method="post" action="/articles">
  <raasta-editor name="body" preset="cms" format="mdx" locale="en" content-language="en-GB" mode="wysiwyg">
    <textarea># New article</textarea>
  </raasta-editor>

  <button type="submit">Publish</button>
</form>
```

## React (`@raasta/react`)

Run `npm install @raasta/react` in an application with React and React DOM 18 or later. Use a client component in apps that render on the server.

```tsx
"use client";

import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [content, setContent] = useState("# New article");

  return <RaastaEditor preset="cms" locale="fa" theme="auto" value={content} onChange={setContent} />;
}
```

You can also wrap React components as allowlisted MDX components with `reactComponent(MyComponent, { kind: "flow", hasChildren: true, props: { ... } })`, or mount imperatively via `useRaastaEditor(options)`.

## Standalone SSR & DOM Renderer (`@raasta/renderer`)

Run `npm install @raasta/renderer`. Use `renderToHtml` on the server. It returns an HTML string and requires no DOM.

```ts
import { renderToHtml } from "@raasta/renderer";

const source = "# Geometry\n\n$a^2 + b^2 = c^2$";
const html = renderToHtml(source, { format: "mdx" });
```

In the browser, mount a fragment with `renderToDom` or use `createPreview` for repeated updates. Include the exported `rendererCss` stylesheet once per document. The following example assumes an `<article id="article"></article>` host.

```ts
import { rendererCss, renderToDom } from "@raasta/renderer";

const style = document.createElement("style");
style.textContent = rendererCss;
document.head.append(style);
document.getElementById("article")!.replaceChildren(renderToDom("# Geometry\n\n$a^2 + b^2 = c^2$"));
```

## Styling & CSS `@layer raasta`

All Raasta stylesheets (`@raasta/editor`, `@raasta/renderer`, `@raasta/source`, `@raasta/wysiwyg`) are wrapped in **`@layer raasta`**.

Put global resets in a lower layer to keep heading spacing, list markers and inline code wrapping consistent across hosts. Set theme tokens on the editor root. Unlayered host rules take precedence over layered rules.

```css
/* Declare layer order at the top of your main stylesheet */
@layer reset, raasta;

@layer reset {
  h1,
  h2,
  h3,
  p,
  ul,
  ol {
    margin: 0;
  }
  ul,
  ol {
    padding: 0;
    list-style: none;
  }
}

/* Unlayered theme overrides cleanly customize Raasta tokens */
.rst-editor {
  --rst-accent: #0b7285;
  --rst-radius: 10px;
  --rst-font-sans: "Vazirmatn", system-ui, sans-serif;
  --rst-font-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

If you prefer bundling CSS statically instead of runtime injection, pass `injectStyles: false` and import `@raasta/editor/style.css`.

---

## VS Code Webview & Strict CSP Integration

Supply the host's style nonce and resource URLs. Check external links and incoming messages in the host before acting on them. The [VS Code extension](../apps/vscode) is a complete host built this way.

VS Code already records every document edit, so let it own undo: pass `history` to send undo and redo to the extension host, and apply the result with `setValue(text, { revealChange: true })`. Without `history`, the editor and the document each keep their own stack.

```ts
import { createEditor, applyTheme, themeFromCssVariables, VSCODE_THEME } from "@raasta/editor";

const editor = createEditor(document.getElementById("root")!, {
  preset: "cms",
  format: "md",
  theme: document.body.classList.contains("vscode-dark") ? "dark" : "light",
  // Honored for <style> fallbacks and Mermaid SVG <style> tags under strict CSP
  styleNonce: window.__CSP_NONCE__,
  // Point KaTeX woff2 fonts to your webview URI (or omit to use bundled local fonts)
  katexFontsUrl: window.__KATEX_FONTS_URI__,
  // Delegate external link clicks to the VS Code extension host
  onOpenLink(href) {
    vscode.postMessage({ type: "openExternal", href });
  },
  history: {
    undo: () => vscode.postMessage({ type: "undo" }),
    redo: () => vscode.postMessage({ type: "redo" }),
  },
  onChange(value, ctrl) {
    vscode.postMessage({ type: "edit", value, dirty: ctrl.isDirty() });
  },
});

// Map VS Code's --vscode-* theme tokens onto Raasta's --rst-* variables via CSSOM
applyTheme(editor.root, themeFromCssVariables(VSCODE_THEME));

// Respond to host theme changes or external edits without remounting
window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  if (event.data.type === "theme") {
    editor.updateOptions({ theme: event.data.kind === "dark" ? "dark" : "light" });
  } else if (event.data.type === "externalEdit") {
    editor.setValue(event.data.text, { markClean: true, revealChange: event.data.isUndo });
  }
});
```
