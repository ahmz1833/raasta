# راستا (Raasta)

ویرایشگر **Markdown/MDX** برای متن فارسی، راست‌به‌چپ و دوجهته. این فایل یک README معمولی به قالب `.md` است.

[![npm](https://img.shields.io/npm/v/@raasta/editor.svg)](https://www.npmjs.com/package/@raasta/editor)

## نصب

```bash
npm install @raasta/editor
# یا
pnpm add @raasta/editor
```

## استفادهٔ سریع

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("app")!, {
  preset: "cms",
  format: "md", // پروندهٔ Markdown ساده
});
```

## ویژگی‌ها

- تشخیص جهت هر خط از نخستین نویسهٔ قوی
- میان‌بر نیم‌فاصله با <kbd>Shift</kbd>+<kbd>Space</kbd>
- جدول‌های GFM با ستون‌های چپ‌چین و راست‌چین
- [x] پشتیبانی از فهرست کارها
- [ ] افزونهٔ VS Code (به‌زودی)

| گزینه | نوع | پیش‌فرض |
| :--- | :---: | ---: |
| `preset` | `string` | `"cms"` |
| `format` | `"md" \| "mdx"` | `"mdx"` |
| `locale` | `"fa" \| "en"` | `"fa"` |

## مشارکت

1. مخزن را fork کنید.
2. شاخه‌ای تازه بسازید: `git checkout -b feature/نام-ویژگی`
3. درخواست ادغام (Pull Request) بفرستید.

> برای گزارش اشکال، لطفاً نسخهٔ مرورگر و یک نمونهٔ کوچک بازتولید را بفرستید.

---

مجوز: GPL-3.0-only
