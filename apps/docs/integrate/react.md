# React

Install `@raasta/react` in an app with React 18 or later. Apply the [KaTeX setting](/guide/install#configure-katex) too.

```tsx
"use client";

import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [text, setText] = useState("# New article");
  return <RaastaEditor format="md" value={text} onChange={setText} />;
}
```

`"use client"` is for frameworks with server components, such as Next.js.

All [editor options](/config/options) are props, and changing a prop updates the running editor. Use `defaultValue` instead of `value` if you don't want to control the text.

## Reach the editor

A ref gives you the [editor controller](/api/editor):

```tsx
import { useRef } from "react";
import type { EditorController } from "@raasta/editor";
import { RaastaEditor } from "@raasta/react";

export function Draft() {
  const editor = useRef<EditorController | null>(null);
  return (
    <>
      <RaastaEditor ref={editor} format="md" defaultValue="" />
      <button onClick={() => console.log(editor.current?.getValue())}>Save</button>
    </>
  );
}
```

## Use the hook

`useRaastaEditor` mounts the editor on an element of yours:

```tsx
import { useRaastaEditor } from "@raasta/react";

export function Notes() {
  const { ref, editor } = useRaastaEditor({ format: "md", value: "# Notes" });
  return (
    <section>
      <div ref={ref} />
      <button onClick={() => editor?.markClean()}>Mark as saved</button>
    </section>
  );
}
```

`value` is only the starting text here. Change it later with `editor.setValue`.

## React components in documents

`reactComponent` turns a component of yours into an [MDX component](/integrate/components):

```tsx
import type { ReactNode } from "react";
import { RaastaEditor, reactComponent } from "@raasta/react";

function Alert({ tone, children }: { tone?: string; children?: ReactNode }) {
  return <aside className={`alert alert-${tone ?? "info"}`}>{children}</aside>;
}

const components = [
  reactComponent(Alert, {
    name: "Alert",
    kind: "flow",
    hasChildren: true,
    props: { tone: { type: "enum", options: ["info", "danger"], default: "info" } },
  }),
];

export function Editor() {
  return <RaastaEditor components={components} defaultValue={'<Alert tone="danger">\n\nCareful!\n\n</Alert>'} />;
}
```

Set `name` explicitly. Without it Raasta uses the function's name, which a production build may shorten. Define the list outside your component so it isn't rebuilt on every render.
