# فرمان‌ها

هر فرمان را با `editor.exec(name, args)` اجرا کنید. همین نام‌ها در [فهرست نوار ابزار](/fa/config/toolbar) هم به کار می‌روند.

```ts
editor.exec("bold");
editor.exec("heading", { level: 2 });
```

## متن {#text}

| فرمان                              | آرگومان‌ها      |
| ---------------------------------- | --------------- |
| `bold`، `italic`، `strike`، `code` |                 |
| `link`                             | `href`، `title` |
| `inlineMath`                       |                 |
| `clearFormatting`                  |                 |
| `undo`، `redo`                     |                 |

## بلوک‌ها {#blocks}

| فرمان                                       | آرگومان‌ها                                                     |
| ------------------------------------------- | -------------------------------------------------------------- |
| `paragraph`                                 |                                                                |
| `heading`                                   | `level`، از 1 تا 6                                             |
| `bulletList`، `orderedList`، `taskList`     |                                                                |
| `blockquote`                                |                                                                |
| `callout`                                   | `kind`، مثلاً `"tip"`                                           |
| `codeBlock`                                 | `lang`                                                         |
| `mathBlock`، `mermaid`، `hr`، `frontmatter` |                                                                |
| `table`                                     | `rows`، `cols`                                                 |
| `image`                                     | `src`، `alt`، `title`. بدون آرگومان، پنجرهٔ تصویر را باز می‌کند |
| `component`                                 | `name`، `props`. بدون آرگومان، فهرست کامپوننت‌ها را باز می‌کند |

## جدول‌ها {#tables}

برای این فرمان‌ها مکان‌نما باید داخل جدول باشد.

| فرمان                                               | آرگومان‌ها                                         |
| --------------------------------------------------- | -------------------------------------------------- |
| `addRowBefore`، `addRowAfter`، `deleteRow`          |                                                    |
| `addColumnBefore`، `addColumnAfter`، `deleteColumn` |                                                    |
| `alignColumn`                                       | `align`: `"left"`، `"center"`، `"right"` یا `null` |
| `deleteTable`                                       |                                                    |

## جهت و نما {#direction-and-view}

| فرمان                                                                        | آرگومان‌ها                                                                   |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `insertZwnj`                                                                 |                                                                              |
| `toggleDir`                                                                  | `dir`: `"rtl"`، `"ltr"` یا `"auto"`. بدون آن، جهت هر بار به حالت بعدی می‌رود |
| `toggleInvisibles`                                                           |                                                                              |
| `toggleLineNumbers`، `toggleActiveLine`، `toggleWordWrap`، `toggleMonospace` |                                                                              |

[میان‌برهای پیش‌فرض](/fa/editor/shortcuts) با نام‌های `COMMAND_KEYS`، `HEADING_KEY_PREFIX` و `MODE_KEYS` در دسترس‌اند.
