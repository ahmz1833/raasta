# Rendering without an editor

`@raasta/renderer` turns Markdown and MDX into safe HTML, with the same direction rules, math, callouts and code colors as the editor. It works on a server and in the browser.

## On the server

```ts
import { renderToHtml } from "@raasta/renderer";

const html = renderToHtml("# Geometry\n\n$a^2 + b^2 = c^2$", { format: "md" });
```

Add the stylesheet to the page once. `rendererCss` is a string:

```ts
import { rendererCss } from "@raasta/renderer";

const head = `<style>${rendererCss}</style>`;
```

Server HTML shows a Mermaid diagram as its code, because drawing it needs a browser.

## In the browser

`renderToDom` returns a fragment with diagrams, copy buttons and mounted components:

```ts
import { renderToDom } from "@raasta/renderer";

document.getElementById("article")!.replaceChildren(renderToDom(source, { format: "md" }));
```

For text that changes, `createPreview` updates only the blocks that differ:

```ts
import { createPreview } from "@raasta/renderer";

const preview = createPreview(document.getElementById("preview")!, { format: "md" });
preview.update(source);
```

Call `preview.destroy()` when you are done.

To change the text size or line spacing, set the CSS variables `--rst-zoom` and `--rst-line-spacing` on an element around the content. Both are `1` by default.

## MDX components

Pass the same list you give the editor:

```ts
renderToHtml(source, { components });
```

For server HTML, a component's `render` must return a string. Elements, and components made with `mount` or `reactComponent`, only appear in the browser. On the server, their children are shown without the component around them.

All options are in the [renderer reference](/api/renderer#options).
