# اولین ویرایشگر

در این صفحه یک ویرایشگر می‌سازیم، نوشتهٔ کاربر را ذخیره می‌کنیم و سند دیگری را در آن باز می‌کنیم. پیش از شروع، [`@raasta/editor` را نصب کنید](/fa/guide/install) و تنظیم KaTeX را هم انجام دهید.

## ساختن ویرایشگر {#mount-it}

یک المان برای ویرایشگر در صفحه بگذارید:

```html
<div id="editor"></div>
```

بعد از اینکه این المان در صفحه قرار گرفت، ویرایشگر را بسازید:

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("editor")!, {
  format: "md",
  value: "# Hello\n\nStart writing here.",
});
```

استایل‌ها خودشان بارگذاری می‌شوند. اگر گزینهٔ دیگری ندهید، پیش‌تنظیم `cms` فعال می‌شود: حالت دیداری، نوار ابزار کامل و نوار وضعیت، با رابط کاربری انگلیسی.

::: tip Markdown یا MDX؟
قالب پیش‌فرض `mdx` است و در آن `{` و `<` معنای خاصی دارند. اگر سندهای شما کامپوننت MDX ندارند، از `format: "md"` استفاده کنید.
:::

## ذخیرهٔ تغییرات {#save-changes}

`onChange` پس از هر ویرایش، کل متن را می‌گیرد:

```ts
const editor = createEditor(document.getElementById("editor")!, {
  format: "md",
  value: localStorage.getItem("draft") ?? "",
  onChange(value) {
    localStorage.setItem("draft", value);
  },
});
```

اگر ذخیره با دکمه انجام می‌شود، مقدار را بخوانید و بعد آن را ذخیره‌شده علامت بزنید:

```ts
async function save() {
  await fetch("/api/article", { method: "PUT", body: editor.getValue() });
  editor.markClean();
}
```

`editor.isDirty()` می‌گوید تغییر ذخیره‌نشده‌ای هست یا نه.

## باز کردن سند دیگر {#load-another-document}

```ts
editor.setValue(nextArticle, { markClean: true });
```

`setValue` تابع `onChange` را صدا نمی‌زند، مگر اینکه `emit: true` بدهید.

## رابط و محتوای فارسی {#persian-interface-and-content}

```ts
createEditor(document.getElementById("editor")!, {
  format: "md",
  locale: "fa",
});
```

`locale` زبان رابط کاربری را مشخص می‌کند و زبان و جهت پیش‌فرض محتوا هم از آن می‌آید. اگر می‌خواهید این دو متفاوت باشند (مثلاً نوار ابزار انگلیسی برای محتوای فارسی)، صفحهٔ [زبان‌ها](/fa/config/languages) را ببینید.

## حذف ویرایشگر {#clean-up}

وقتی ویرایشگر را از صفحه برمی‌دارید، `editor.destroy()` را صدا بزنید. [کامپوننت React](/fa/integrate/react) و [Web Component](/fa/integrate/web-component) این کار را خودشان انجام می‌دهند.

## قدم‌های بعدی {#next-steps}

- [پیش‌تنظیمی](/fa/config/presets) را انتخاب کنید که به صفحهٔ شما می‌خورد.
- [آپلود تصویر](/fa/integrate/assets) را وصل کنید.
- سندهای ذخیره‌شده را با [renderer](/fa/integrate/renderer) نمایش دهید.
