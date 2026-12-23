# React

`@raasta/react` را در برنامه‌ای با React نسخهٔ ۱۸ به بعد نصب کنید و [تنظیم KaTeX](/fa/guide/install#configure-katex) را هم انجام دهید.

```tsx
"use client";

import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [text, setText] = useState("# New article");
  return <RaastaEditor format="md" value={text} onChange={setText} />;
}
```

`"use client"` برای فریم‌ورک‌هایی است که server component دارند، مثل Next.js.

همهٔ [گزینه‌های ویرایشگر](/fa/config/options) به شکل prop در دسترس‌اند و تغییر هر prop همان ویرایشگر در حال کار را به‌روز می‌کند. اگر نمی‌خواهید متن را خودتان کنترل کنید، به‌جای `value` از `defaultValue` استفاده کنید.

## دسترسی به ویرایشگر {#reach-the-editor}

با ref به [کنترلر ویرایشگر](/fa/api/editor) می‌رسید:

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

## استفاده از هوک {#use-the-hook}

`useRaastaEditor` ویرایشگر را روی المان خودتان می‌سازد:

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

اینجا `value` فقط متن اولیه است. بعداً آن را با `editor.setValue` عوض کنید.

## کامپوننت‌های React در سند {#react-components-in-documents}

`reactComponent` یک کامپوننت شما را به [کامپوننت MDX](/fa/integrate/components) تبدیل می‌کند:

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

`name` را حتماً مشخص کنید. در غیر این صورت راستا از نام تابع استفاده می‌کند و بیلد پروداکشن ممکن است این نام را کوتاه کند. فهرست را بیرون از کامپوننت خود تعریف کنید تا با هر رندر دوباره ساخته نشود.
