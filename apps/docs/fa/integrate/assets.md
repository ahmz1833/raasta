# تصویر و آپلود

راستا فایلی را ذخیره نمی‌کند. شما یک شیء `assets` به آن می‌دهید که به فضای ذخیره‌سازی خودتان وصل است. همهٔ بخش‌های این شیء اختیاری‌اند.

```ts
import { createEditor, type AssetAdapter } from "@raasta/editor";

const assets: AssetAdapter = {
  accept: "image/*",
  maxSize: 5 * 1024 * 1024,
  async upload(file, { signal }) {
    const body = new FormData();
    body.append("file", file);
    const response = await fetch("/api/images", { method: "POST", body, signal });
    if (!response.ok) throw new Error("Upload failed");
    const { url } = await response.json();
    return { url, alt: file.name };
  },
};

createEditor(host, { assets });
```

با وجود `upload`، نویسنده می‌تواند تصویر را بچسباند، رها کند یا انتخاب کند. بدون آن هم می‌تواند تصویر را با نشانی‌اش اضافه کند.

| عضو                      | معنی                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `upload(file, context)`  | فایل را ذخیره می‌کند و `url` آن را، همراه با `alt` و `title` اختیاری، برمی‌گرداند                   |
| `openPicker(options)`    | کتابخانهٔ رسانهٔ شما را باز می‌کند. فایل‌های انتخاب‌شده را برمی‌گرداند، یا `null` اگر کاربر منصرف شود |
| `resolvePreviewUrl(url)` | نشانی ذخیره‌شده را به نشانی‌ای تبدیل می‌کند که مرورگر بتواند نمایش دهد                              |
| `accept`                 | نوع فایل‌های مجاز. پیش‌فرض آن `"image/*"` است                                                       |
| `maxSize`                | بیشترین حجم فایل به بایت. فایل‌های بزرگ‌تر پیش از اجرای `upload` رد می‌شوند                         |

`context` در آپلود این‌ها را دارد: `kind` (`"image"` یا `"file"`)، یک `signal` که با لغو آپلود abort می‌شود و `onProgress(fraction)` که عددی از 0 تا 1 می‌گیرد و پیام پیشرفت را به‌روز می‌کند.

::: warning هشدار
`accept` و `maxSize` فقط برای راحتی کاربرند. نوع و حجم فایل را روی سرور هم بررسی کنید.
:::

## نشانی‌های خصوصی یا داخلی {#private-or-internal-addresses}

اگر در سندها چیزی غیر از نشانی عمومی ذخیره می‌شود، `resolvePreviewUrl` آن را برای نمایش تبدیل می‌کند. نشانی اصلی در سند باقی می‌ماند:

```ts
const assets: AssetAdapter = {
  async resolvePreviewUrl(url) {
    if (!url.startsWith("media:")) return url;
    const response = await fetch(`/api/sign?id=${encodeURIComponent(url.slice(6))}`);
    return response.text();
  },
};
```

## دنبال کردن آپلودها {#follow-uploads}

ویرایشگر [رویدادهای](/fa/api/editor#events) `uploadStart`، `uploadProgress` و `uploadEnd` را می‌فرستد. مثلاً می‌توانید هنگام آپلود، دکمهٔ ذخیره را غیرفعال کنید.
