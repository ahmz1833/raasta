# Raasta integrations

Start with the [installation guide](./INSTALL.md). See the [editor options](../packages/core/src/types.ts) for the full TypeScript API.

## Web Component (`<raasta-editor>`)

Import the form-associated custom element in your client bundle. The example assumes a bundler or an import map.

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

```tsx
import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [content, setContent] = useState("# New article");

  return <RaastaEditor preset="cms" locale="fa" theme="auto" value={content} onChange={setContent} />;
}
```

You can also wrap React components as allowlisted MDX components with `reactComponent(MyComponent, { kind: "flow", hasChildren: true, props: { ... } })`, or mount imperatively via `useRaastaEditor(options)`.

## Standalone SSR & DOM Renderer (`@raasta/renderer`)

Render Markdown/MDX safely on the server (`renderToHtml`, no DOM required) or hydrate interactive components and previews in the browser (`renderToDom`, `createPreview`).

```ts
import { renderToHtml, renderToDom } from "@raasta/renderer";

const source = "# Geometry\n\n$a^2 + b^2 = c^2$";
const html = renderToHtml(source, {
  locale: "fa",
  dir: "rtl",
  format: "mdx",
});

const fragment = renderToDom(source, {
  locale: "fa",
});
document.getElementById("article")!.replaceChildren(fragment);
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

Supply the host's style nonce and resource URLs. Check external links and incoming messages in the host before acting on them.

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
    editor.setValue(event.data.text, { markClean: true });
  }
});
```
