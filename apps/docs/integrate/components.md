# MDX components

In MDX documents, writers can use components that you register. A component is a name, its properties, and a function that draws it.

```ts
import { createEditor, type MdxComponentSpec } from "@raasta/editor";

const video: MdxComponentSpec = {
  name: "Video",
  kind: "flow",
  hasChildren: false,
  label: { en: "Video" },
  props: {
    src: { type: "url", required: true, label: "Address" },
    title: { type: "string", dir: "auto" },
  },
  render({ props }) {
    const element = document.createElement("video");
    element.src = String(props.src ?? "");
    element.title = String(props.title ?? "");
    element.controls = true;
    return element;
  },
};

createEditor(host, { format: "mdx", components: [video] });
```

The writer can now add a video from the toolbar or the `/` menu and fill in its properties in a form. The document stores plain MDX:

```mdx
<Video src="/intro.mp4" title="Introduction" />
```

## Describe a component

| Field                  | Meaning                                                                         |
| ---------------------- | ------------------------------------------------------------------------------- |
| `name`                 | The tag name. It must start with a capital letter                               |
| `kind`                 | `"flow"` for a block, `"text"` for something inside a line                      |
| `hasChildren`          | Whether it wraps other content                                                  |
| `props`                | Its properties, described below                                                 |
| `label`, `description` | Text for menus, or one text per interface language                              |
| `icon`                 | Inline SVG for menus                                                            |
| `defaultChildren`      | Markdown placed inside a new one                                                |
| `hidden`               | `true` keeps it out of the menus but allows it in documents                     |
| `render`               | Draws it. Returns an element, or an HTML string that Raasta sanitizes           |
| `mount`                | Draws it into an element you're given. Used instead of `render` when both exist |

## Describe its properties

| Field                  | Meaning                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `type`                 | `"string"`, `"number"`, `"boolean"`, `"enum"`, `"url"` or `"json"` |
| `label`, `description` | Text for the form                                                  |
| `required`             | Report a problem when it is missing                                |
| `default`              | Value for a new component                                          |
| `options`              | The choices for an `enum`                                          |
| `dir`                  | Direction of the text field                                        |
| `multiline`            | Use a larger text field                                            |

Property values are plain data. `count={3}` works, but `count={getCount()}` is never run.

## Content inside a component

Mark where the content goes with `data-rst-slot="children"`:

```ts
const note: MdxComponentSpec = {
  name: "Note",
  kind: "flow",
  hasChildren: true,
  defaultChildren: "Write the note here.",
  render: () => `<aside class="rst-note"><div data-rst-slot="children"></div></aside>`,
};
```

In visual mode the writer edits the content in place.

In an HTML string, only class names that start with `rst-` are kept. Return an element if you need other classes or inline styles.

## Update and clean up

`mount` suits components with their own state. It may return `update` and `destroy`:

```ts
const counter: MdxComponentSpec = {
  name: "Counter",
  kind: "text",
  hasChildren: false,
  props: { start: { type: "number", default: 0 } },
  mount(element, context) {
    const draw = (start: unknown) => (element.textContent = `Count: ${start ?? 0}`);
    draw(context.props.start);
    return {
      update: (next) => void draw(next.props.start),
      destroy: () => element.replaceChildren(),
    };
  },
};
```

For React, use [`reactComponent`](/integrate/react#react-components-in-documents).

Both functions receive `props`, `children`, `dir`, `locale` and `target`. `target` is `"editor"` while editing and `"render"` in final output.

## Components you didn't register

They are kept in the document and shown in a frame with a warning. Set `features.unknownComponents` to `false` to report them as errors.
