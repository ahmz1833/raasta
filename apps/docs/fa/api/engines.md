# موتورها

ویرایشگر پوسته‌ای دور دو موتور است. فقط وقتی به این پکیج‌ها نیاز دارید که بخواهید پوستهٔ دیگری بسازید. برای بیشتر برنامه‌ها [`@raasta/editor`](/fa/api/editor) مناسب است.

## `@raasta/source` {#raasta-source}

| خروجی                                        | توضیح            |
| -------------------------------------------- | ---------------- |
| `createSourceEngine(parent, value, context)` | موتور CodeMirror |
| `sourceCss`                                  | CSS این موتور    |

## `@raasta/wysiwyg` {#raasta-wysiwyg}

| خروجی                                         | توضیح                                            |
| --------------------------------------------- | ------------------------------------------------ |
| `createWysiwygEngine(parent, value, context)` | موتور ProseMirror                                |
| `wysiwygCss`، `wysiwygCoreCss`                | CSS این موتور، با منوها و بدون آن‌ها             |
| `schema`، `nodes`، `marks`                    | schema مربوط به ProseMirror                      |
| `mdastToDoc`، `docToMdast`، `docToMarkdown`   | تبدیل بین درخت‌های Markdown و سندهای ProseMirror |
| `parseMarkdownFragment`، `serializeSlice`     | همان، برای بخشی از سند                           |
| `cleanPastedHtml`، `looksLikeMarkdown`        | هنگام چسباندن به کار می‌روند                     |
| `directionIconPath`                           | آیکون دکمهٔ جهت                                   |

## اینترفیس موتور {#the-engine-interface}

هر دو تابع یک `EditorEngine` برمی‌گردانند که با `editor.getEngine()` هم به آن می‌رسید.

| عضو                                                       | توضیح                                                  |
| --------------------------------------------------------- | ------------------------------------------------------ |
| `kind`، `dom`، `scrollDOM`                                | نوع موتور و المان‌هایش                                 |
| `getValue()`، `setValue(value, options?)`                 | متن. `addToHistory: false` تاریخچهٔ واگرد را پاک می‌کند |
| `exec`، `can`، `getSelectionInfo`، `focus`، `hasFocus`    | فرمان‌ها و انتخاب                                      |
| `insertText`، `insertMarkdown`                            | درج محتوا                                              |
| `getTopLine`، `scrollToLine`، `setCursorLine`، `onScroll` | موقعیت، بر پایهٔ سطرهای متن خام                         |
| `getDiagnostics`                                          | مشکل‌ها، در موتور متن خام                              |
| `updateOptions(settings)`                                 | تنظیمات جدید را اعمال می‌کند                           |
| `destroy()`                                               | موتور را حذف می‌کند                                    |

`context` که به این تابع‌ها می‌دهید یک `EngineContext` است. تنظیمات، تجزیه‌گر و کامپوننت‌ها را در خود دارد و تغییرات، وضعیت انتخاب و درخواست‌های آپلود را دریافت می‌کند. مرجع آن [تعریف نوعش](https://github.com/ahmz1833/raasta/blob/main/packages/core/src/types.ts) است.
