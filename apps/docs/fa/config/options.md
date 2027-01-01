# گزینه‌ها

این گزینه‌ها را به `createEditor` بدهید، در کامپوننت React به شکل prop بنویسید یا در Web Component در ویژگی `options` بگذارید. بیشترشان را بعداً با `editor.updateOptions({ … })` می‌توانید تغییر دهید.

## عمومی {#general}

| گزینه             | پیش‌فرض              | معنی                                                                                         |
| ----------------- | -------------------- | -------------------------------------------------------------------------------------------- |
| `preset`          | `"cms"`              | نام یک [پیش‌تنظیم](/fa/config/presets) یا پیش‌تنظیم خودتان                                   |
| `format`          | `"mdx"`              | `"md"` برای Markdown ساده و `"mdx"` برای MDX                                                 |
| `value`           | `""`                 | سند اولیه                                                                                    |
| `mode`            | از پیش‌تنظیم         | `"wysiwyg"`، `"source"` یا `"split"`                                                         |
| `locale`          | `"en"`               | زبان رابط کاربری، `"en"` یا `"fa"`                                                           |
| `contentLanguage` | مثل `locale`         | زبان سند، مثلاً `"en-GB"` یا `"ar"`                                                           |
| `dir`             | از `contentLanguage` | جهت بلوک‌هایی که حرفی ندارند                                                                 |
| `uiDir`           | از `locale`          | جهت نوار ابزار و منوها                                                                       |
| `messages`        |                      | جایگزین [متن‌های رابط کاربری](/fa/config/languages#change-the-wording)                       |
| `placeholder`     | راهنمای آماده        | متنی که در سند خالی نمایش داده می‌شود                                                        |
| `readOnly`        | `false`              | نمایش سند بدون امکان ویرایش                                                                  |
| `theme`           | `"auto"`             | `"light"`، `"dark"` یا `"auto"` برای پیروی از سیستم                                          |
| `mermaidStyle`    | `"default"`          | سبک نمودارهای Mermaid                                                                        |
| `className`       |                      | کلاس CSS اضافه برای المان ویرایشگر                                                           |
| `components`      | `[]`                 | [کامپوننت‌های MDX](/fa/integrate/components) مجاز در سند                                     |
| `assets`          |                      | [آپلود و انتخاب فایل](/fa/integrate/assets) در برنامهٔ شما                                    |
| `extensions`      |                      | [دکمه‌ها، موردهای منو و پلاگین‌های اضافه](/fa/config/toolbar)                                |
| `onChange`        |                      | پس از هر ویرایش، با متن جدید و ویرایشگر صدا زده می‌شود                                       |
| `onOpenLink`      | تب جدید باز می‌کند   | وقتی کاربر پیوندی را باز می‌کند صدا زده می‌شود                                               |
| `history`         |                      | [واگرد و ازنوی](/fa/integrate/vscode#in-a-webview) خودتان، به‌جای مال ویرایشگر               |
| `injectStyles`    | `true`               | اگر [فایل CSS](/fa/config/theming#load-the-css-yourself) را خودتان بارگذاری می‌کنید، `false` |
| `styleNonce`      |                      | nonce برای [CSP سخت‌گیرانه](/fa/integrate/vscode#content-security-policy)                    |
| `katexFontsUrl`   | قلم‌های همراه پکیج   | محل بارگذاری قلم‌های ریاضی، یا `false` برای حذفشان                                           |
| `name`            |                      | نام فیلد فرم، که Web Component از آن استفاده می‌کند                                          |

## قابلیت‌ها {#features}

`features` مشخص می‌کند سند چه چیزهایی می‌تواند داشته باشد و ویرایش چطور انجام شود.

### محتوا {#content}

| قابلیت              | پیش‌فرض                          | معنی                                                                                   |
| ------------------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| `modes`             | `["wysiwyg", "source", "split"]` | حالت‌هایی که کاربر می‌تواند انتخاب کند. اولی حالت جایگزین است                          |
| `gfmTables`         | `true`                           | جدول‌ها                                                                                |
| `taskLists`         | `true`                           | مربع‌های تیک در فهرست‌ها                                                               |
| `strikethrough`     | `true`                           | `~~text~~`                                                                             |
| `autolinks`         | `true`                           | تبدیل نشانی‌های وب به پیوند                                                            |
| `math`              | `true`                           | فرمول‌های LaTeX                                                                        |
| `mermaid`           | `true`                           | رسم بلوک‌های کد `mermaid`                                                              |
| `callouts`          | `true`                           | کادرهای `> [!note]`                                                                    |
| `codeBlocks`        | `true`                           | نمایش بلوک کد در نوار ابزار و منوها                                                    |
| `images`            | `true`                           | نمایش تصویر در نوار ابزار و منوها                                                      |
| `frontmatter`       | `true`                           | YAML در ابتدای سند                                                                     |
| `rawHtml`           | `true`                           | HTML داخل سند. همیشه پیش از نمایش پاکسازی می‌شود                                       |
| `customJsx`         | `true`                           | نحو MDX و کامپوننت‌ها. با `format: "md"` همیشه خاموش است                               |
| `unknownComponents` | `true`                           | نگه داشتن کامپوننت‌هایی که ثبت نکرده‌اید، همراه با هشدار. با `false` خطا محسوب می‌شوند |
| `allowEsm`          | `false`                          | نگه داشتن سطرهای `import` و `export`. هیچ‌وقت اجرا نمی‌شوند                            |
| `allowExpressions`  | `false`                          | نگه داشتن `{expressions}`. هیچ‌وقت اجرا نمی‌شوند                                       |

### ویرایش {#editing}

| قابلیت              | پیش‌فرض | معنی                                                                               |
| ------------------- | ------- | ---------------------------------------------------------------------------------- |
| `inputRules`        | `true`  | تبدیل [Markdown تایپ‌شده](/fa/editor/writing#markdown-you-can-type) در حالت دیداری |
| `smartPairs`        | `true`  | بستن خودکار پرانتز و نقل‌قول، و گذاشتن آن‌ها دو طرف متن انتخاب‌شده                 |
| `tabIndents`        | `false` | [نگه داشتن Tab در متن](/fa/editor/writing#tab-key) به‌جای رفتن به دکمهٔ بعدی        |
| `findReplace`       | `true`  | [جست‌وجو و جایگزینی](/fa/editor/writing#find-and-replace) با Ctrl+F و Ctrl+H       |
| `spellcheck`        | `false` | غلط‌یاب مرورگر                                                                     |
| `scrollSync`        | `true`  | اسکرول هم‌زمان دو ستون                                                             |
| `justifyParagraphs` | `false` | تراز دوطرفهٔ بندها در حالت دیداری و پیش‌نمایش                                       |

### فارسی {#persian}

| قابلیت                    | پیش‌فرض                                              | معنی                                                                         |
| ------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| `zwnjShortcuts`           | `true`                                               | میان‌برها و دکمهٔ نیم‌فاصله                                                   |
| `showInvisibles`          | `false`                                              | نمایش نیم‌فاصله و دیگر نویسه‌های نامرئی                                      |
| `normalizePersianOnPaste` | `false`، یا `true` وقتی `contentLanguage` فارسی باشد | [مرتب کردن متن فارسی هنگام چسباندن](/fa/editor/bidi#cleaning-pasted-persian) |
| `pasteDigits`             | `"keep"`                                             | تبدیل رقم‌ها به `"persian"` یا `"latin"`، در همان مرتب‌سازی                  |

### نمای متن خام {#source-view}

| قابلیت              | پیش‌فرض | معنی                  |
| ------------------- | ------- | --------------------- |
| `sourceLineNumbers` | `true`  | شمارهٔ سطرها           |
| `sourceActiveLine`  | `true`  | برجسته کردن سطر فعلی  |
| `sourceWordWrap`    | `true`  | شکستن سطرهای بلند     |
| `sourceMonospace`   | `true`  | استفاده از قلم هم‌عرض |

## رابط کاربری {#chrome}

`chrome` اجزای دور متن را کنترل می‌کند.

| گزینه          | پیش‌فرض  | معنی                                                                                     |
| -------------- | -------- | ---------------------------------------------------------------------------------------- |
| `toolbar`      | `"full"` | `"full"`، `"compact"`، `"floating"`، `"none"` یا [فهرستی از دکمه‌ها](/fa/config/toolbar) |
| `bubbleMenu`   | `true`   | منوی قالب‌بندی روی متن انتخاب‌شده                                                        |
| `slashMenu`    | `true`   | منوی بلوک‌ها با زدن `/`                                                                  |
| `modeSwitcher` | `true`   | دکمه‌های حالت. برای نمایش بعضی از حالت‌ها یک فهرست بدهید                                 |
| `statusBar`    | `true`   | `false`، یا شیئی که بخش‌هایی از آن را خاموش می‌کند                                       |
| `blockHandles` | `false`  | دستگیره‌هایی کنار بلوک‌ها برای جابه‌جایی و تغییرشان                                      |
| `outline`      | `false`  | فهرست سرتیترها                                                                           |

بخش‌های نوار وضعیت `wordCount`، `mode`، `dir`، `zwnjIndicator` و `diagnostics` هستند:

```ts
createEditor(host, { chrome: { statusBar: { mode: false, zwnjIndicator: false } } });
```

## چیدمان {#layout}

| گزینه                  | پیش‌فرض   | معنی                                                               |
| ---------------------- | --------- | ------------------------------------------------------------------ |
| `minHeight`            | `"16rem"` | کمترین ارتفاع                                                      |
| `maxHeight`            | `"none"`  | بیشترین ارتفاع، پیش از اینکه ویرایشگر اسکرول بخورد                 |
| `height`               | `"auto"`  | ارتفاع ثابت. در این صورت ویرایشگر از داخل اسکرول می‌خورد           |
| `contentMaxWidth`      | `"52rem"` | عرض ستون متن                                                       |
| `splitRatio`           | `0.5`     | سهم ستون متن خام در حالت دوستونه، از 0 تا 1                        |
| `splitCollapseWidthPx` | `720`     | در عرض کمتر از این، حالت دوستونه تب‌دار می‌شود                     |
| `toolbarOverflow`      | `"menu"`  | رفتار نوار ابزار وقتی جا نمی‌شود: `"menu"`، `"wrap"` یا `"scroll"` |
| `lineNumberPosition`   | `"auto"`  | `"left"`، `"right"` یا `"auto"` برای پیروی از متن                  |
| `zoom`                 | `1`       | اندازهٔ متن، از 0.5 تا 2 برابر `--rst-font-size`                    |
| `lineSpacing`          | `1`       | ضریب ارتفاع خط و فاصلهٔ بین بلوک‌ها، از 0.7 تا 1.5                  |
| `fontFamily`           | `""`      | قلم سند. [قلم‌ها](/fa/config/theming#fonts) را ببینید              |
| `codeFontFamily`       | `""`      | قلم کد و متن خام هم‌عرض                                            |

کاربر می‌تواند `zoom`، `lineSpacing` و `lineNumberPosition` را از منوی **گزینه‌های نما** تغییر دهد. برای ذخیرهٔ انتخابش به `layoutChange` گوش دهید:

```ts
editor.on("layoutChange", ({ layout }) => {
  const saved = JSON.parse(localStorage.getItem("editor-layout") ?? "{}");
  localStorage.setItem("editor-layout", JSON.stringify({ ...saved, ...layout }));
});
```

## تغییر گزینه‌ها در حین کار {#change-options-later}

```ts
editor.updateOptions({
  theme: "dark",
  features: { spellcheck: true },
});
```

`features`، `chrome`، `layout`، `extensions` و `messages` با مقدارهای فعلی ترکیب می‌شوند. سند حفظ می‌شود و معمولاً متن انتخاب‌شده و تاریخچهٔ واگرد هم باقی می‌ماند. ولی اگر محتوای مجاز سند را عوض کنید (مثلاً `math` یا `rawHtml`)، ناحیهٔ ویرایش از نو ساخته می‌شود و تاریخچهٔ واگرد پاک می‌شود.
