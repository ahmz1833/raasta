# نوار ابزار و منوها

## انتخاب دکمه‌های نوار ابزار {#choose-the-toolbar-items}

به `chrome.toolbar` یک فهرست بدهید. `"|"` یک جداکننده اضافه می‌کند.

```ts
createEditor(host, {
  chrome: { toolbar: ["bold", "italic", "link", "|", "bulletList", "image", "|", "mode", "fullscreen"] },
});
```

موردهای فهرست همان [نام فرمان‌ها](/fa/api/commands) هستند، به‌اضافهٔ `mode` برای دکمه‌های حالت، `fullscreen` برای تمام‌صفحه و `help` برای فهرست میان‌برها. دکمهٔ قابلیت‌هایی که خاموش کرده‌اید نمایش داده نمی‌شود.

فهرست‌های آماده با نام `TOOLBAR_FULL` و `TOOLBAR_COMPACT` در دسترس‌اند و می‌توانید چیزی به آن‌ها اضافه کنید:

```ts
import { createEditor, TOOLBAR_FULL } from "@raasta/editor";

createEditor(host, { chrome: { toolbar: [...TOOLBAR_FULL, "help"] } });
```

`toolbar: "floating"` نوار ابزار را حذف می‌کند و فقط منوی قالب‌بندی روی متن انتخاب‌شده باقی می‌ماند.

## افزودن دکمهٔ خودتان {#add-your-own-button}

دکمه را در `extensions.toolbarItems` تعریف کنید و `id` آن را در نوار ابزار بگذارید:

```ts
createEditor(host, {
  chrome: { toolbar: ["bold", "italic", "|", "signature"] },
  extensions: {
    toolbarItems: [
      {
        id: "signature",
        label: { en: "Insert signature", fa: "Signature" },
        run(editor) {
          editor.insertMarkdown("\n\n*The editors*");
        },
      },
    ],
  },
});
```

| فیلد                | معنی                                                            |
| ------------------- | --------------------------------------------------------------- |
| `id`                | نامی که در فهرست نوار ابزار می‌آید                              |
| `label`             | متن دکمه، یا یک متن برای هر زبان رابط کاربری                    |
| `icon`              | SVG به شکل متن                                                  |
| `shortcut`          | در راهنمای دکمه نمایش داده می‌شود، ولی خود کلید را فعال نمی‌کند |
| `run(editor)`       | با کلیک صدا زده می‌شود                                          |
| `isActive(editor)`  | اگر `true` برگرداند، دکمه فشرده نمایش داده می‌شود               |
| `isEnabled(editor)` | اگر `false` برگرداند، دکمه غیرفعال می‌شود                       |

## افزودن به منوی اسلش {#add-to-the-slash-menu}

هر مورد می‌تواند Markdown درج کند، یک فرمان آماده را اجرا کند یا تابع شما را صدا بزند:

```ts
createEditor(host, {
  extensions: {
    slashCommands: [
      {
        id: "meeting",
        label: "Meeting notes",
        keywords: ["agenda", "minutes"],
        markdown: "## Meeting\n\n- [ ] Agenda\n- [ ] Decisions",
      },
      { id: "warning", label: "Warning box", command: "callout", args: { kind: "warning" } },
      { id: "today", label: "Today's date", run: (editor) => editor.insertText(new Date().toDateString()) },
    ],
  },
});
```

`group` مورد را زیر یک عنوان قرار می‌دهد: `basic`، `lists`، `media`، `advanced` (پیش‌فرض)، `components` یا نامی که خودتان انتخاب می‌کنید. `icon` یک SVG به شکل متن می‌گیرد.

## افزودن پلاگین به ویرایشگر {#add-editor-plugins}

`extensions.source` برای حالت متن خام [افزونه‌های CodeMirror 6](https://codemirror.net/docs/) را می‌گیرد و `extensions.wysiwyg` برای حالت دیداری [پلاگین‌های ProseMirror](https://prosemirror.net/docs/) را. برنامهٔ شما باید از همان نسخه‌ای از پکیج‌های CodeMirror و ProseMirror استفاده کند که راستا استفاده می‌کند. اگر دو نسخه در یک باندل باشند، با هم کار نمی‌کنند.
