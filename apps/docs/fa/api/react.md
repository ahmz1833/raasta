# React

خروجی‌های `@raasta/react`. نمونه‌ها در [راهنمای React](/fa/integrate/react) آمده‌اند.

## `<RaastaEditor>` {#raastaeditor}

همهٔ [گزینه‌های ویرایشگر](/fa/config/options) را به شکل prop می‌گیرد، با این موارد اضافه یا متفاوت:

| Prop                           | توضیح                                           |
| ------------------------------ | ----------------------------------------------- |
| `value`                        | متن، وقتی خودتان کنترلش می‌کنید                 |
| `defaultValue`                 | متن اولیه، وقتی کنترلش نمی‌کنید                 |
| `onChange(value, editor)`      | پس از هر ویرایش صدا زده می‌شود                  |
| `onModeChange(mode, previous)` | با تغییر حالت صدا زده می‌شود                    |
| `className`، `style`           | روی المان بیرونی اعمال می‌شوند                  |
| `editorClassName`              | کلاس المان `.rst-editor` که داخل آن است         |
| `ref`                          | [`EditorController`](/fa/api/editor) را می‌گیرد |

## `useRaastaEditor(options)` {#useraastaeditor-options}

`{ ref, editor }` را برمی‌گرداند. `ref` را به یک المان وصل کنید. `editor` تا پیش از mount شدن `null` است. گزینه‌هایی که تغییر کنند هنگام رندر اعمال می‌شوند، به‌جز `value` که فقط متن اولیه است.

## `reactComponent(Component, options)` {#reactcomponent-component-options}

یک [`MdxComponentSpec`](/fa/integrate/components#describe-a-component) برمی‌گرداند. `options` همان فیلدها را می‌گیرد، به‌جز `render` و `mount`. اگر `name` را ندهید، `displayName` یا نام تابع کامپوننت به کار می‌رود.
