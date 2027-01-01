# ویرایشگر

```ts
import { createEditor } from "@raasta/editor";

const editor = createEditor(element, options);
```

`createEditor` ویرایشگر را داخل `element` می‌سازد. [`options`](/fa/config/options) اختیاری است. نتیجه یک `EditorController` است.

## سند {#document}

| متد                         | توضیح                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getValue()`                | متن فعلی                                                                                                                                                                  |
| `setValue(value, options?)` | متن را جایگزین می‌کند. `emit: true` رویداد `change` را هم می‌فرستد و `markClean: true` متن را ذخیره‌شده حساب می‌کند. `revealChange: true` مکان‌نما را به محل تغییر می‌برد |
| `isDirty()`                 | آیا متن با آخرین وضعیت ذخیره‌شده فرق دارد                                                                                                                                 |
| `markClean()`               | متن فعلی را ذخیره‌شده حساب می‌کند                                                                                                                                         |
| `validate()`                | [مشکل‌های](#problems) متن                                                                                                                                                 |
| `insertText(text)`          | متن ساده را در محل مکان‌نما درج می‌کند                                                                                                                                    |
| `insertMarkdown(markdown)`  | محتوای قالب‌بندی‌شده را در محل مکان‌نما درج می‌کند                                                                                                                        |

## حالت و گزینه‌ها {#mode-and-options}

| متد                       | توضیح                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `getMode()`               | `"wysiwyg"`، `"source"` یا `"split"`                                                                             |
| `setMode(mode, options?)` | حالت را عوض می‌کند و `{ ok, mode, diagnostics }` را برمی‌گرداند. `force: true` با وجود خطا هم حالت را عوض می‌کند |
| `getOptions()`            | همهٔ تنظیمات در حال استفاده                                                                                       |
| `updateOptions(options)`  | [تغییر تنظیمات](/fa/config/options#change-options-later)                                                         |

## فرمان‌ها و انتخاب {#commands-and-selection}

| متد                    | توضیح                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exec(command, args?)` | یک [فرمان](/fa/api/commands) را اجرا می‌کند و برمی‌گرداند که کاری انجام شد یا نه                                                                  |
| `can(command)`         | آیا فرمان الان در دسترس است                                                                                                                       |
| `getSelectionInfo()`   | وضعیت [انتخاب](#selection)                                                                                                                        |
| `focus()`              | مکان‌نما را به داخل ویرایشگر می‌برد                                                                                                               |
| `openFind(options?)`   | [جست‌وجو](/fa/editor/writing#find-and-replace) را باز می‌کند. `replace: true` ردیف جایگزینی را هم نشان می‌دهد. اگر خاموش باشد `false` برمی‌گرداند |

## چرخهٔ عمر {#life-cycle}

| عضو                  | توضیح                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| `root`               | المان `.rst-editor`                                                    |
| `on(event, handler)` | به یک رویداد گوش می‌دهد. تابعی برمی‌گرداند که گوش دادن را متوقف می‌کند |
| `getEngine()`        | [موتور](/fa/api/engines) فعال، برای کارهای پیشرفته                     |
| `destroy()`          | ویرایشگر را حذف و آپلودها را لغو می‌کند                                |

## رویدادها {#events}

| رویداد            | داده                       | زمان                                 |
| ----------------- | -------------------------- | ------------------------------------ |
| `ready`           |                            | ویرایشگر آمادهٔ کار شد                |
| `change`          | `value`، `dirty`           | کاربر سند را ویرایش کرد              |
| `modeChange`      | `mode`، `previous`         | حالت عوض شد                          |
| `layoutChange`    | `layout`                   | کاربر گزینه‌های نما را تغییر داد     |
| `modeBlocked`     | `requested`، `diagnostics` | خطاها مانع حالت دیداری شدند          |
| `diagnostics`     | `diagnostics`              | فهرست مشکل‌ها تغییر کرد              |
| `selectionChange` | وضعیت [انتخاب](#selection) | مکان‌نما یا متن انتخاب‌شده تغییر کرد |
| `focus`، `blur`   |                            | ویرایشگر فوکوس گرفت یا از دست داد    |
| `uploadStart`     | `id`، `file`               | آپلود شروع شد                        |
| `uploadProgress`  | `id`، `fraction`           | آپلود پیش رفت                        |
| `uploadEnd`       | `id`، `ref` یا `error`     | آپلود تمام شد یا شکست خورد           |
| `destroy`         |                            | ویرایشگر در حال حذف شدن است          |

## انتخاب {#selection}

| فیلد            | توضیح                                                    |
| --------------- | -------------------------------------------------------- |
| `line`          | سطر مکان‌نما در متن خام، از 1. در حالت دیداری تقریبی است |
| `dir`           | جهت بلوک فعلی                                            |
| `dirOverride`   | جهتی که کاربر ثابت کرده، یا `"auto"`                     |
| `empty`         | آیا چیزی انتخاب نشده است                                 |
| `selectedChars` | تعداد نویسه‌های انتخاب‌شده                               |
| `active`        | فرمان‌های فعال، مثل `{ bold: true, heading: 2 }`         |
| `nearZwnj`      | آیا مکان‌نما کنار نیم‌فاصله است                          |

## مشکل‌ها {#problems}

`validate()` و رویداد `diagnostics` از این ساختار استفاده می‌کنند:

| فیلد             | توضیح                              |
| ---------------- | ---------------------------------- |
| `severity`       | `"error"`، `"warning"` یا `"info"` |
| `code`           | یکی از کدهای جدول بعد              |
| `message`        | توضیح به انگلیسی                   |
| `params`         | مقدارهای لازم برای پیام ترجمه‌شده  |
| `line`، `column` | محل مشکل، از 1                     |
| `from`، `to`     | محل مشکل به شکل آفست در متن، از 0  |

| کد                             | معنی                                       |
| ------------------------------ | ------------------------------------------ |
| `mdx-syntax`                   | MDX قابل خواندن نیست                       |
| `esm-disallowed`               | `import` یا `export`                       |
| `expression-disallowed`        | یک عبارت `{…}`                             |
| `unknown-component`            | کامپوننتی که ثبت نکرده‌اید                 |
| `invalid-prop`، `missing-prop` | ویژگی اشتباه یا جاافتادهٔ یک کامپوننت       |
| `raw-html-disallowed`          | HTML، وقتی `rawHtml` خاموش است             |
| `jsx-disallowed`               | کامپوننت، در جایی که کامپوننت‌ها خاموش‌اند |
| `unsafe-url`                   | نشانی‌ای مثل `javascript:`                 |
| `frontmatter-syntax`           | پیش‌دادهٔ خراب                              |

## استایل‌ها {#styles}

| خروجی                                           | توضیح                                         |
| ----------------------------------------------- | --------------------------------------------- |
| `editorCss`                                     | کل CSS به شکل رشته                            |
| `buildEditorCss({ katexFontsUrl })`             | همان، با محل دیگری برای قلم‌ها                |
| `injectStyles(root?, { nonce, katexFontsUrl })` | CSS را به سند یا shadow root اضافه می‌کند     |
| `applyTheme(element, variables)`                | متغیرهای CSS را روی یک المان تعریف می‌کند     |
| `themeFromCssVariables(map)`                    | این متغیرها را از متغیرهای برنامهٔ شما می‌سازد |
| `VSCODE_THEME`                                  | نگاشت آماده برای VS Code                      |

## فهرست سرفصل‌ها {#outline}

برای نمایش فهرست سرفصل‌ها در ویرایشگر، `chrome.outline` را روی `true` بگذارید. فهرست در کنار متن و در ویرایشگر باریک بالای آن قرار می‌گیرد. برای پیش‌نمایش مستقل از `createPreviewOutline` استفاده کنید، `outlineCss` را همراه سبک‌های رندرکننده بارگذاری کنید و پیش‌نمایش را در ظرفی جدا قرار دهید.

برای انتخاب چیدمان، `chrome.outlineLayout` در ویرایشگر یا `layout` در پیش‌نمایش را روی `auto`، `floating` یا `docked` بگذارید. حالت پیش‌فرض `auto` در صورت وجود فضای کافی از حاشیهٔ سند استفاده می‌کند. با `outline.setLayout("docked")` چیدمان پیش‌نمایش را تغییر دهید.

```ts
import { createPreviewOutline } from "@raasta/editor";

const outline = createPreviewOutline(preview.dom, { visible: true });
```

با `outline.show(false)` فهرست را ببندید و با `outline.localize("fa")` زبان را تغییر دهید. پیش از حذف پیش‌نمایش، `outline.destroy()` را فراخوانی کنید. برای حفظ جای خواندن، تابع اختیاری `preservePosition` باید هنگام تغییر چیدمان، تابعی را که دریافت می‌کند اجرا کند.

## ابزارهای کمکی {#helpers}

| خروجی                           | توضیح                                                 |
| ------------------------------- | ----------------------------------------------------- |
| `revealHeading(editor, target)` | رفتن به شمارهٔ خط یا نشانی سرفصل مانند `#intro`        |
| `extractHeadings(source)`       | سرتیترها، به شکل `{ level, text, line }`              |
| `computeOverflow`               | نوار ابزار با آن تصمیم می‌گیرد کدام موردها جا می‌شوند |

`@raasta/editor` همهٔ خروجی‌های [`@raasta/core`](/fa/api/core) را هم دارد. `@raasta/editor/element` تابع `defineRaastaElement` و نوع `RaastaEditorElement` را برای [Web Component](/fa/integrate/web-component) در اختیارتان می‌گذارد.
