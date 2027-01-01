# تم و CSS

## روشن و تیره {#light-and-dark}

مقدار پیش‌فرض `theme`، `"auto"` است و از سیستم پیروی می‌کند. اگر سایت شما کلید جداگانه‌ای برای این کار دارد، `"light"` یا `"dark"` بگذارید و با تغییر کلید آن را به‌روز کنید:

```ts
editor.updateOptions({ theme: "dark" });
```

## رنگ‌ها و قلم‌ها {#colors-and-fonts}

متغیرهای CSS را روی `.rst-editor` تعریف کنید:

```css
.rst-editor {
  --rst-accent: #0b7285;
  --rst-radius: 10px;
  --rst-font-sans: "Vazirmatn", system-ui, sans-serif;
}
```

متغیرها باید روی خود `.rst-editor` باشند. مقداری که روی المان والد بگذارید اثری ندارد، چون ویرایشگر مقدارهای پیش‌فرض خودش را تعریف می‌کند. رنگی که به این شکل تعیین کنید در هر دو تم به کار می‌رود. برای مقدارهای مخصوص تم تیره از `.rst-editor[data-theme="dark"]` استفاده کنید.

راستا قلمی دانلود نمی‌کند. قلم‌هایی را که نام می‌برید خودتان در صفحه بارگذاری کنید.

| متغیر                                            | کاربرد                             |
| ------------------------------------------------ | ---------------------------------- |
| `--rst-bg`، `--rst-fg`                           | پس‌زمینه و متن                     |
| `--rst-fg-muted`                                 | متن کم‌رنگ‌تر                      |
| `--rst-surface`، `--rst-surface-2`               | نوار ابزار، منوها و حالت hover     |
| `--rst-bar-bg`                                   | فقط نوار ابزار و نوار وضعیت        |
| `--rst-gutter-bg`                                | فقط شمارهٔ سطرها                    |
| `--rst-border`                                   | خط‌های دور                         |
| `--rst-accent`، `--rst-accent-fg`                | موردهای فعال و متن روی آن‌ها       |
| `--rst-danger`، `--rst-warning`، `--rst-success` | رنگ‌های وضعیت                      |
| `--rst-selection`                                | متن انتخاب‌شده                     |
| `--rst-code-bg`                                  | پس‌زمینهٔ کد                        |
| `--rst-invisible`                                | نشانهٔ نویسه‌های نامرئی             |
| `--rst-shadow`، `--rst-focus-ring`               | سایه و خط دور فوکوس                |
| `--rst-radius`                                   | گردی گوشه‌ها                       |
| `--rst-font-sans`، `--rst-font-mono`             | قلم‌ها                             |
| `--rst-font-size`، `--rst-line-height`           | اندازه و ارتفاع خط متن             |
| `--rst-ui-font-size`                             | اندازهٔ متن نوار ابزار و نوار وضعیت |
| `--rst-pad-inline`، `--rst-pad-block`            | فضای دور متن                       |

## قلم‌ها {#fonts}

`--rst-font-sans` و `--rst-font-mono` قلم‌های کل ویرایشگرند و نوار ابزار و منوها را هم شامل می‌شوند. اگر فقط می‌خواهید قلم سند عوض شود، از [گزینه‌های `layout`](/fa/config/options#layout) استفاده کنید:

```ts
createEditor(host, { layout: { fontFamily: "Georgia", codeFontFamily: "'Fira Code'" } });
```

یا همین کار را در CSS انجام دهید، که برای [صفحه‌های بدون ویرایشگر](/fa/integrate/renderer) هم کار می‌کند:

```css
.rst-editor {
  --rst-content-font: Georgia;
  --rst-content-font-mono: "Fira Code";
}
```

اول قلم شما امتحان می‌شود و حرف‌هایی که در آن نباشند از قلم تم می‌آیند. به این ترتیب، با انتخاب یک قلم لاتین هم متن فارسی همچنان با وزیرمتن نمایش داده می‌شود. در انتهای فهرست، نام عمومی مثل `serif` ننویسید، چون ممکن است مرورگر سراغ قلم فارسی خودش برود.

## سبک نمودارها {#diagram-style}

با گزینهٔ `mermaidStyle` در ویرایشگر یا پیش‌نمایش، یکی از سبک‌های `default`، `classic`، `neo`، `redux` یا `redux-color` را انتخاب کنید. هر سبک متناسب با پوستهٔ برنامه روشن یا تیره می‌شود. تغییر سبک، متن سند و جهت نمودار را تغییر نمی‌دهد. جهت خواندن هر برچسب فارسی یا انگلیسی جداگانه تعیین می‌شود.

```ts
editor.updateOptions({ mermaidStyle: "neo" });
```

## رنگ‌های کد {#code-colors}

رنگ‌های کد `--rst-syntax-keyword`، `--rst-syntax-string`، `--rst-syntax-comment`، `--rst-syntax-number`، `--rst-syntax-function`، `--rst-syntax-operator`، `--rst-syntax-variable`، `--rst-syntax-punctuation`، `--rst-syntax-regexp`، `--rst-syntax-type` و `--rst-syntax-property` هستند.

اندازه‌هایی مثل ارتفاع و عرض ستون را با [گزینه‌های `layout`](/fa/config/options#layout) تعیین کنید و نه با CSS.

## CSS سایت شما {#your-site-s-css}

همهٔ استایل‌های راستا در لایهٔ CSS با نام `raasta` هستند، پس هر قانونی که بیرون از لایه‌ها بنویسید بر آن‌ها اولویت دارد. این کار تغییر ظاهر را ساده می‌کند، ولی ریست‌های سراسری مثل `h1 { margin: 0 }` هم به داخل ویرایشگر می‌رسند. ریست‌ها را در لایهٔ پایین‌تری بگذارید:

```css
@layer reset, raasta;

@layer reset {
  h1,
  h2,
  p,
  ul {
    margin: 0;
  }
}
```

## بارگذاری CSS توسط خودتان {#load-the-css-yourself}

ویرایشگر به شکل پیش‌فرض استایل‌هایش را به صفحه اضافه می‌کند. اگر می‌خواهید آن‌ها را در باندل خودتان بگذارید:

```ts
import "@raasta/editor/style.css";

createEditor(host, { injectStyles: false });
```

داخل shadow root همان رفتار پیش‌فرض کافی است، چون استایل‌ها به همان shadow root اضافه می‌شوند که ویرایشگر در آن است.
