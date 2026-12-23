# JavaScript

این صفحه چیزهایی را توضیح می‌دهد که برنامه‌ها معمولاً بعد از [اولین ویرایشگر](/fa/guide/quick-start) لازم دارند. فهرست همهٔ متدها در [مرجع API](/fa/api/editor) آمده است.

## واکنش به رویدادها {#react-to-events}

`editor.on` تابعی برمی‌گرداند که گوش دادن به رویداد را متوقف می‌کند:

```ts
const stop = editor.on("modeChange", ({ mode, previous }) => {
  console.log(`${previous} → ${mode}`);
});

stop();
```

هشدار دربارهٔ تغییرات ذخیره‌نشده:

```ts
window.addEventListener("beforeunload", (event) => {
  if (editor.isDirty()) event.preventDefault();
});
```

## بررسی سند {#check-a-document}

`validate` مشکل‌های متن فعلی را همراه با شمارهٔ سطر برمی‌گرداند:

```ts
const errors = editor.validate().filter((problem) => problem.severity === "error");
if (errors.length === 0) publish(editor.getValue());
```

## کنترل ویرایشگر از رابط کاربری خودتان {#control-the-editor-from-your-own-ui}

```ts
boldButton.addEventListener("click", () => {
  editor.exec("bold");
  editor.focus();
});

editor.on("selectionChange", (selection) => {
  boldButton.disabled = !editor.can("bold");
  boldButton.classList.toggle("active", Boolean(selection.active.bold));
});
```

همهٔ فرمان‌ها در صفحهٔ [فرمان‌ها](/fa/api/commands) آمده‌اند. `insertMarkdown` و `insertText` محتوا را در محل مکان‌نما اضافه می‌کنند.

## رندر سمت سرور {#server-side-rendering}

ویرایشگر به مرورگر نیاز دارد. در فریم‌ورکی که روی سرور رندر می‌کند، آن را در کدی بسازید که فقط در مرورگر اجرا می‌شود، مثلاً در یک effect یا هوک mount. برای نمایش سند از سمت سرور از [renderer](/fa/integrate/renderer) استفاده کنید.

## Shadow DOM {#shadow-dom}

ویرایشگر را مثل همیشه در المانی داخل shadow root بسازید تا استایل‌ها هم به همان shadow root اضافه شوند. اگر آن المان هنوز به صفحه وصل نشده، ریشه را خودتان مشخص کنید:

```ts
createEditor(host, { injectStyles: { root: shadowRoot } });
```
