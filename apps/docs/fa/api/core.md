# Core

`@raasta/core` بخش‌هایی را دارد که به مرورگر نیاز ندارند. `@raasta/editor` هم همهٔ آن‌ها را در اختیارتان می‌گذارد.

## تجزیهٔ متن {#parsing}

```ts
import { createPipeline } from "@raasta/core";

const pipeline = createPipeline({ format: "md" });
const { ok, tree, diagnostics } = pipeline.parse("# Title");
```

| متد                         | توضیح                                                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `parse(source)`             | `{ ok, tree, diagnostics }`. مقدار `tree` یک درخت [mdast](https://github.com/syntax-tree/mdast) است، یا `null` اگر متن قابل خواندن نباشد |
| `parseTree(source)`         | فقط درخت، یا `null`                                                                                                                      |
| `validate(source)`          | فقط [مشکل‌ها](/fa/api/editor#problems)                                                                                                   |
| `serialize(tree, options?)` | درخت را دوباره به متن تبدیل می‌کند                                                                                                       |

`createPipeline` این گزینه‌ها را می‌پذیرد: `format`، `gfm`، `tables`، `taskLists`، `strikethrough`، `autolinks`، `math`، `frontmatter`، `callouts`، `mdx`، `rawHtml`، `allowEsm`، `allowExpressions`، `unknownComponents` و `registry`. مقدارهای پیش‌فرض در `DEFAULT_PIPELINE_OPTIONS` هستند. `serialize` برای انتخاب نویسه‌های نشانه‌گذاری، `bullet`، `emphasis`، `strong` و `fence` را می‌پذیرد.

| تابع                                           | توضیح                                    |
| ---------------------------------------------- | ---------------------------------------- |
| `serializeFragment(pipeline, nodes, options?)` | متن بخشی از درخت                         |
| `offsetToLineCol(source, offset)`              | سطر و ستون یک آفست                       |
| `LineIndex`                                    | همان، برای آفست‌های زیاد در یک متن       |
| `syntaxErrorDiagnostic(error, source)`         | خطای تجزیه‌گر را به یک مشکل تبدیل می‌کند |
| `diagnosticMessage(code, params?)`             | متن انگلیسی یک مشکل                      |
| `isIntrinsicJsx(name)`                         | آیا یک تگ HTML است و نه کامپوننت         |

## متن فارسی {#persian-text}

```ts
import { countWords, normalizePersianText, ZWNJ } from "@raasta/core";

const clean = normalizePersianText(text, { digits: "persian" });
```

| تابع                                                      | توضیح                                                                                  |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `normalizePersianText(text, options?)`                    | متن ساده را مرتب می‌کند                                                                |
| `normalizeMarkdownSource(source, pipeline, options?)`     | فقط نوشته‌های سند را مرتب می‌کند. کد، فرمول، پیوندها و کامپوننت‌ها دست‌نخورده می‌مانند |
| `normalizeMdastText(tree, options?)`                      | همان کار روی یک درخت، بدون ساختن نسخهٔ جدید                                             |
| `normalizePastedText(text, pipeline, options?, context?)` | کاری که ویرایشگر هنگام چسباندن انجام می‌دهد                                            |
| `countWords(text)`                                        | کلمه‌ها را می‌شمارد. نیم‌فاصله کلمه را به دو کلمه تقسیم نمی‌کند                        |

| گزینه               | پیش‌فرض  | توضیح                                                             |
| ------------------- | -------- | ----------------------------------------------------------------- |
| `arabicLetters`     | `true`   | «ي» و «ك» عربی را فارسی می‌کند                                    |
| `digits`            | `"keep"` | `"persian"` رقم‌های عربی را تبدیل می‌کند و `"latin"` هر دو نوع را |
| `cleanZwnj`         | `true`   | نیم‌فاصله‌های تکراری و نابجا را حذف می‌کند                        |
| `removeKashida`     | `false`  | کشیده‌ها را حذف می‌کند                                            |
| `stripBidiControls` | `true`   | نویسه‌های کنترل جهت را حذف می‌کند. LRM و RLM باقی می‌مانند        |

این پیش‌فرض‌ها در `DEFAULT_PERSIAN_NORMALIZE` هستند. `ZWNJ`، `ZWJ`، `LRM` و `RLM` خود این نویسه‌ها هستند و `INVISIBLE_CHARS` و `INVISIBLE_RE` همهٔ نویسه‌های نامرئی را در بر می‌گیرند.

## جهت {#direction}

| تابع                                                                                                            | توضیح                                                |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `detectDirection(text, …)`                                                                                      | جهت یک تکه متن                                       |
| `detectLineDirection`، `detectDocumentDirection`، `detectSourceLineDirections`                                  | همان، برای یک سطر Markdown، یک سند یا همهٔ سطرها      |
| `detectMajorityDirection`، `countStrongDirections`، `strongDirection`، `hasRtl`                                 | اندازه‌گیری‌هایی که تشخیص جهت بر پایهٔ آن‌هاست        |
| `resolveDirection`                                                                                              | جهت ثابت را با جهت تشخیص‌داده‌شده ترکیب می‌کند       |
| `nextDirectionOverride`                                                                                         | مرحلهٔ بعدی، وقتی کاربر جهت را عوض می‌کند             |
| `leadingDirMark`، `leadingDirMarkSpan`، `applyLeadingDirMark`، `stripLeadingDirMarks`، `applyLineDirectionMark` | خواندن و نوشتن نویسهٔ نامرئی‌ای که جهت را ثابت می‌کند |
| `blockPrefixLength`، `stripBlockPrefix`                                                                         | رد شدن از نشانه‌های Markdown در ابتدای سطر           |
| `findLtrIslands`                                                                                                | پیدا کردن بخش‌های چپ‌به‌راست، مثل کد                 |
| `findAttachedSymbols(text, base)`                                                                               | پیدا کردن نمادهای چسبیده به کلمه‌ای با جهت دیگر      |
| `languageDirection(language, fallback)`                                                                         | جهت یک زبان                                          |

## مکان‌نما در متن ترکیبی {#caret-in-mixed-text}

`buildVisualCaretStops` جاهایی را که مکان‌نما می‌تواند در یک سطر بایستد فهرست می‌کند و `stepVisualCaret` و `stepVisualWord` نویسه‌به‌نویسه و کلمه‌به‌کلمه بین آن‌ها حرکت می‌کنند. `stepVisualRowCaret` در سطری که شکسته می‌شود نویسه‌به‌نویسه حرکت می‌کند. هنگام انتخاب متن، `extend` را به `stepVisualWord` بدهید تا متنی که جهتش با بند فرق دارد، بعد از عبور مکان‌نما از آن در انتخاب باشد. `resolveBidiRuns`، `findVisualCaretStopIndex`، `caretStopAt` و `paragraphEdgeStop` به این دو کمک می‌کنند. با این تابع‌ها می‌توانید ویرایشگر خودتان را با همین قواعد بسازید.

## تنظیمات {#settings}

| خروجی                                                  | توضیح                                                  |
| ------------------------------------------------------ | ------------------------------------------------------ |
| `PRESETS`                                              | پیش‌تنظیم‌های آماده                                    |
| `MERMAID_STYLES`                                       | سبک‌های قابل انتخاب برای نمودارها                      |
| `DEFAULT_FEATURES`، `DEFAULT_CHROME`، `DEFAULT_LAYOUT` | پیش‌فرض‌های صفحهٔ [گزینه‌ها](/fa/config/options)        |
| `TOOLBAR_FULL`، `TOOLBAR_COMPACT`                      | فهرست‌های آمادهٔ نوار ابزار                             |
| `resolveOptions(options)`                              | تنظیمات کامل برای گزینه‌های داده‌شده                   |
| `resolvePreset(preset)`                                | یک پیش‌تنظیم، همراه با آن‌هایی که از آن‌ها شروع می‌کند |
| `pipelineOptionsFrom(settings)`                        | گزینه‌های تجزیه‌گر برای همان تنظیمات                   |
| `COMMAND_KEYS`، `HEADING_KEY_PREFIX`، `MODE_KEYS`      | میان‌برهای پیش‌فرض                                     |

## متن‌های رابط کاربری {#interface-text}

`en` و `fa` فهرست پیام‌ها هستند و `getMessages`، `createTranslator` و `localize` آن‌ها را می‌خوانند. `DEFAULT_LOCALE` برابر `"en"` است و `LOCALE_DIR` جهت هر زبان را مشخص می‌کند.

## کامپوننت‌ها و پیوندها {#components-and-links}

| خروجی                                                                                | توضیح                                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `createComponentRegistry(components)`                                                | پیدا کردن [کامپوننت‌ها](/fa/integrate/components) با نامشان |
| `readJsxProps`، `writeJsxAttributes`، `readAttributeExpression`، `jsxAttributeOrder` | خواندن و نوشتن ویژگی‌های کامپوننت                           |
| `parseLiteral`، `formatLiteral`                                                      | خواندن و نوشتن دادهٔ ساده بدون اجرای کد                      |
| `isSafeUrl(url, context?)`                                                           | آیا استفاده از یک نشانی امن است                             |
| `openLinkSafely(href, hook, window)`                                                 | پیوند را باز می‌کند، مگر اینکه ناامن باشد                   |
| `URL_ATTRIBUTES`                                                                     | نام attributeهایی که نشانی در آن‌ها می‌آید                  |

## جست‌وجو {#find}

`createFindMatcher(query)` تابعی را برمی‌گرداند که هر دو حالت با آن [متن را پیدا می‌کنند](/fa/editor/writing#find-and-replace) و برای الگوی نامعتبر `null` می‌دهد. `stepFindMatch` و `findMatchIndex` برای حرکت بین نتیجه‌ها هستند. ویرایشگر حداکثر `MAX_FIND_MATCHES` مورد را برجسته می‌کند.

## رنگ‌های کد {#code-colors}

`@raasta/core/code` ابزارهایی را دارد که ویرایشگر و renderer کد را با آن‌ها رنگی می‌کنند: `codeHighlighter`، `fenceName`، `highlightFence`، `fenceLanguage`، `FENCE_LANGUAGES`، `codeTokenCss` و `syntaxColor`.
