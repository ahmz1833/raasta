# رندر بدون ویرایشگر

`@raasta/renderer` متن Markdown و MDX را به HTML امن تبدیل می‌کند. تشخیص جهت، فرمول‌ها، کادرهای نکته و رنگ کدها در آن مثل ویرایشگر است و هم روی سرور کار می‌کند و هم در مرورگر.

## روی سرور {#on-the-server}

```ts
import { renderToHtml } from "@raasta/renderer";

const html = renderToHtml("# Geometry\n\n$a^2 + b^2 = c^2$", { format: "md" });
```

فایل CSS را یک بار به صفحه اضافه کنید. `rendererCss` یک رشته است:

```ts
import { rendererCss } from "@raasta/renderer";

const head = `<style>${rendererCss}</style>`;
```

در HTML سمت سرور، نمودارهای Mermaid به شکل کد نمایش داده می‌شوند، چون رسم آن‌ها به مرورگر نیاز دارد.

## در مرورگر {#in-the-browser}

`renderToDom` یک fragment برمی‌گرداند که نمودارها، دکمه‌های کپی و کامپوننت‌ها در آن آماده‌اند:

```ts
import { renderToDom } from "@raasta/renderer";

document.getElementById("article")!.replaceChildren(renderToDom(source, { format: "md" }));
```

برای متنی که تغییر می‌کند، `createPreview` فقط بلوک‌های تغییرکرده را به‌روز می‌کند:

```ts
import { createPreview } from "@raasta/renderer";

const preview = createPreview(document.getElementById("preview")!, { format: "md" });
preview.update(source);
```

وقتی کارتان تمام شد `preview.destroy()` را صدا بزنید.

برای تغییر اندازهٔ متن یا فاصلهٔ خطوط، متغیرهای CSS با نام `--rst-zoom` و `--rst-line-spacing` را روی المانی که محتوا داخل آن است تعیین کنید. مقدار پیش‌فرض هر دو `1` است.

## کامپوننت‌های MDX {#mdx-components}

همان فهرستی را بدهید که به ویرایشگر می‌دهید:

```ts
renderToHtml(source, { components });
```

برای HTML سمت سرور، `render` کامپوننت باید رشته برگرداند. المان‌ها و کامپوننت‌هایی که با `mount` یا `reactComponent` ساخته شده‌اند فقط در مرورگر نمایش داده می‌شوند. روی سرور، محتوای داخلشان بدون خود کامپوننت می‌آید.

همهٔ گزینه‌ها در [مرجع renderer](/fa/api/renderer#options) آمده‌اند.
