# Web Component

`<raasta-editor>` در هر صفحهٔ HTML یا فریم‌ورکی کار می‌کند و مثل `<textarea>` بخشی از فرم می‌شود. این المان در پکیج `@raasta/editor` است.

```html
<script type="module">
  import "@raasta/editor/element";
</script>

<form method="post" action="/articles">
  <raasta-editor name="body" format="md" mode="wysiwyg">
    <textarea># New article</textarea>
  </raasta-editor>
  <button type="submit">Publish</button>
</form>
```

با این import المان ثبت می‌شود. برای استفاده از نام پکیج در import به باندلر یا import map نیاز دارید. متن اولیه از `<textarea>` داخلی می‌آید و `<template>` هم کار می‌کند.

## Attributeها {#attributes}

| Attribute                                          | معنی                                               |
| -------------------------------------------------- | -------------------------------------------------- |
| `name`                                             | نام فیلد فرم                                       |
| `value`                                            | متن اولیه، اگر `<textarea>` داخلی وجود نداشته باشد |
| `format`، `preset`، `mode`، `theme`، `placeholder` | مثل [گزینه‌ها](/fa/config/options)                 |
| `locale`، `content-language`، `dir`                | مثل [گزینه‌های زبان](/fa/config/languages)         |
| `readonly`، `disabled`                             | جلوگیری از ویرایش                                  |
| `style-nonce`                                      | nonce برای CSP سخت‌گیرانه                          |

برای بقیهٔ تنظیمات، از ویژگی `options` استفاده کنید:

```ts
import type { RaastaEditorElement } from "@raasta/editor/element";

const element = document.querySelector<RaastaEditorElement>("raasta-editor")!;
element.options = { features: { math: false }, chrome: { outline: true } };
```

اگر یک تنظیم هم در Attribute و هم در `options` باشد، Attribute اولویت دارد.

## ویژگی‌ها {#properties}

| ویژگی     | معنی                                                                         |
| --------- | ---------------------------------------------------------------------------- |
| `value`   | خواندن یا جایگزین کردن متن                                                   |
| `options` | هر کدام از [گزینه‌های ویرایشگر](/fa/config/options)                          |
| `editor`  | [کنترلر ویرایشگر](/fa/api/editor)، یا `null` پیش از قرار گرفتن المان در صفحه |
| `form`    | فرمی که المان به آن تعلق دارد                                                |

## رویدادها {#events}

| رویداد               | زمان                                                    |
| -------------------- | ------------------------------------------------------- |
| `input`              | پس از هر ویرایش                                         |
| `change`             | وقتی ویرایشگر بعد از یک تغییر فوکوس را از دست می‌دهد    |
| `raasta-change`      | پس از هر ویرایش، با `value` و `dirty` در `event.detail` |
| `raasta-mode-change` | با تغییر حالت، با `mode` و `previous` در `event.detail` |

ریست کردن فرم، متن اولیه را برمی‌گرداند.

## نام تگ دیگر {#another-tag-name}

```ts
import { defineRaastaElement } from "@raasta/editor/element";

defineRaastaElement("article-editor");
```
