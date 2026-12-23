# Renderer

خروجی‌های `@raasta/renderer`. نمونه‌ها در [رندر بدون ویرایشگر](/fa/integrate/renderer) آمده‌اند. ورودی یک رشتهٔ متن یا یک درخت mdast است.

| تابع                                      | توضیح                                                        |
| ----------------------------------------- | ------------------------------------------------------------ |
| `renderToHtml(input, options?)`           | یک رشتهٔ HTML. به مرورگر نیاز ندارد                           |
| `renderToDom(input, options?, document?)` | یک `DocumentFragment` با نمودارها و کامپوننت‌ها              |
| `toHast(input, options?)`                 | درخت [hast](https://github.com/syntax-tree/hast) پاکسازی‌شده |
| `createPreview(element, options?)`        | پیش‌نمایشی که می‌توانید به‌روزش کنید                         |

## گزینه‌ها {#options}

| گزینه               | پیش‌فرض      | توضیح                                                                                                             |
| ------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `format`            | `"mdx"`      | `"md"` یا `"mdx"`                                                                                                 |
| `components`        | ندارد        | [کامپوننت‌های MDX](/fa/integrate/components)                                                                      |
| `locale`            | `"en"`       | زبان متن‌های آماده، مثل عنوان کادرهای نکته                                                                        |
| `contentLanguage`   | مثل `locale` | زبان سند                                                                                                          |
| `dir`               | از زبان      | جهت بلوک‌های بدون حرف                                                                                             |
| `math`              | `true`       | نمایش فرمول‌ها                                                                                                    |
| `mermaid`           | `true`       | رسم نمودارها، در مرورگر                                                                                           |
| `rawHtml`           | `true`       | نگه داشتن HTML پاکسازی‌شده                                                                                        |
| `justifyParagraphs` | `false`      | تراز دوطرفهٔ بندها                                                                                                 |
| `theme`             | `"light"`    | رنگ نمودارها، `"light"` یا `"dark"`                                                                               |
| `resolveUrl`        | ندارد        | تغییر نشانی تصویرها. برای `renderToHtml` نباید async باشد                                                         |
| `sanitize`          | ندارد        | مجاز کردن HTML بیشتر، به شکل یک schema از [hast-util-sanitize](https://github.com/syntax-tree/hast-util-sanitize) |
| `wrapper`           | `true`       | قرار دادن نتیجه در `<div class="rst-content">`، که CSS به آن نیاز دارد                                            |
| `sourceLines`       | `false`      | افزودن شمارهٔ سطرهای متن خام به شکل data attribute                                                                 |
| `target`            | `"render"`   | `"editor"` کامپوننت‌های ناشناخته و محتوای غیرمجاز را هم نمایش می‌دهد                                              |
| `styleNonce`        | ندارد        | nonce برای استایل نمودارها                                                                                        |
| `pipeline`          | ندارد        | یک [pipeline](/fa/api/core#parsing) یا گزینه‌های آن. pipeline آماده جای `format` را می‌گیرد                       |

## پیش‌نمایش {#preview}

| عضو                         | توضیح                                                                |
| --------------------------- | -------------------------------------------------------------------- |
| `dom`                       | المان پیش‌نمایش                                                      |
| `update(source)`            | متن جدید را نمایش می‌دهد                                             |
| `flush()`                   | به‌روزرسانی در انتظار را همین حالا اعمال می‌کند                      |
| `setOptions(options)`       | گزینه‌ها را تغییر می‌دهد                                             |
| `scrollToLine(line, edge?)` | به یک سطر از متن خام می‌رود                                          |
| `getTopLine()`              | سطری از متن خام که بالای صفحه است                                    |
| `onScroll(callback)`        | هنگام اسکرول، با سطر بالای صفحه صدا زده می‌شود                       |
| `onSourceSelect(callback)`  | وقتی خواننده متنی را انتخاب کند، با جای آن در متن خام صدا زده می‌شود |
| `destroy()`                 | پیش‌نمایش را حذف می‌کند                                              |

`onScroll` و `onSourceSelect` تابعی برمی‌گردانند که گوش دادن را متوقف می‌کند.

## استایل‌ها {#styles}

| خروجی                                          | توضیح                                                      |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `rendererCss`                                  | کل CSS به شکل رشته، همراه با KaTeX                         |
| `buildRendererCss(fontUrl?)`                   | همان، با محل دیگری برای قلم‌ها، یا `false` برای حذف قلم‌ها |
| `katexCss(fontUrl?)`                           | فقط بخش KaTeX                                              |
| `KATEX_FONTS_CDN`                              | یک نشانی عمومی برای قلم‌ها، اگر لازم داشتید                |
| `blockSpacing`، `codeCopyCss`، `listMarkerCss` | بخش‌هایی که ویرایشگر از آن‌ها استفاده می‌کند               |

## بخش‌های کوچک‌تر {#smaller-pieces}

| خروجی                                          | توضیح                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `renderMermaidSvg(code, options?)`             | نمودار را به شکل متن SVG خام می‌سازد. پیش از استفاده پاکسازی‌اش کنید  |
| `sanitizeMermaidSvg(svg, document, nonce?)`    | این SVG را برای قرار دادن در صفحه امن می‌کند                          |
| `mountMermaidDiagram(element, code, options?)` | هر دو مرحله، همراه با پیام بارگذاری و خطا. تابعی برای لغو برمی‌گرداند |
| `createCodeCopyButton`                         | دکمهٔ کپی بلوک‌های کد                                                  |
| `orderedMarkerDigits`                          | برای هم‌تراز کردن شماره‌های فهرست                                     |
| `isSafeUrl(url, kind?)`                        | آیا renderer یک نشانی را نگه می‌دارد                                  |
