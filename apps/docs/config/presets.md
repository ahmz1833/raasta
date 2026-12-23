# Presets

A preset is a starting point for the whole editor: its modes, toolbar and layout. Choose one with `preset`, then override anything you like.

```ts
createEditor(host, { preset: "compact", format: "md" });
```

| Preset          | Modes                 | Looks like                                                      |
| --------------- | --------------------- | --------------------------------------------------------------- |
| `cms` (default) | Visual, source, split | Full toolbar and status bar                                     |
| `obsidian`      | Visual, source        | No toolbar. Handles beside blocks, a status bar, a 46rem column |
| `typora`        | Visual, source        | No toolbar or status bar. A heading outline and a 44rem column  |
| `compact`       | Visual                | Small toolbar for comments and forms                            |
| `source-only`   | Source, split         | Source editing with a small toolbar                             |

`compact` also turns off raw HTML, MDX components, callouts and front matter. This is what it looks like:

<LiveEditor demo="compact" />

## Change a preset

`features`, `chrome` and `layout` are merged over the preset, so you only list what differs:

```ts
createEditor(host, {
  preset: "typora",
  chrome: { statusBar: true },
  layout: { contentMaxWidth: "50rem" },
});
```

## Make your own

Pass an object to reuse the same settings in several places. `extends` starts from a built-in preset:

```ts
import { createEditor, type EditorPreset } from "@raasta/editor";

const comments: EditorPreset = {
  name: "comments",
  extends: "compact",
  features: { images: false },
  layout: { minHeight: "5rem" },
  className: "comment-editor",
};

createEditor(host, { preset: comments });
```

| Field                          | Meaning                                                |
| ------------------------------ | ------------------------------------------------------ |
| `name`                         | Required. Shown as `data-preset` on the editor element |
| `extends`                      | A built-in preset to start from                        |
| `mode`                         | The starting mode                                      |
| `features`, `chrome`, `layout` | The same groups as in [Options](/config/options)       |
| `className`                    | A CSS class for the editor element                     |
