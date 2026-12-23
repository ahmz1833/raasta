# کامپوننت‌های MDX

نویسنده در سندهای MDX می‌تواند از کامپوننت‌هایی استفاده کند که شما ثبت کرده‌اید. هر کامپوننت یک نام، چند ویژگی و تابعی دارد که آن را نمایش می‌دهد.

```ts
import { createEditor, type MdxComponentSpec } from "@raasta/editor";

const video: MdxComponentSpec = {
  name: "Video",
  kind: "flow",
  hasChildren: false,
  label: { en: "Video" },
  props: {
    src: { type: "url", required: true, label: "Address" },
    title: { type: "string", dir: "auto" },
  },
  render({ props }) {
    const element = document.createElement("video");
    element.src = String(props.src ?? "");
    element.title = String(props.title ?? "");
    element.controls = true;
    return element;
  },
};

createEditor(host, { format: "mdx", components: [video] });
```

حالا نویسنده می‌تواند از نوار ابزار یا منوی `/` ویدیو اضافه کند و ویژگی‌هایش را در یک فرم پر کند. در سند فقط MDX ساده ذخیره می‌شود:

```mdx
<Video src="/intro.mp4" title="Introduction" />
```

## تعریف کامپوننت {#describe-a-component}

| فیلد                   | معنی                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `name`                 | نام تگ، که باید با حرف بزرگ شروع شود                                                        |
| `kind`                 | `"flow"` برای بلوک و `"text"` برای چیزی که داخل سطر می‌آید                                  |
| `hasChildren`          | آیا محتوای دیگری را در بر می‌گیرد                                                           |
| `props`                | ویژگی‌های کامپوننت، که پایین‌تر توضیح داده شده‌اند                                          |
| `label`، `description` | متن منوها، یا یک متن برای هر زبان رابط کاربری                                               |
| `icon`                 | SVG به شکل متن، برای منوها                                                                  |
| `defaultChildren`      | متن Markdown داخل کامپوننت تازه                                                             |
| `hidden`               | با `true` در منوها نمی‌آید، ولی در سند مجاز است                                             |
| `render`               | کامپوننت را می‌سازد. یک المان برمی‌گرداند یا یک رشتهٔ HTML که راستا پاکسازی‌اش می‌کند        |
| `mount`                | کامپوننت را داخل المانی که می‌گیرد می‌سازد. اگر هر دو باشند، به‌جای `render` استفاده می‌شود |

## تعریف ویژگی‌ها {#describe-its-properties}

| فیلد                   | معنی                                                               |
| ---------------------- | ------------------------------------------------------------------ |
| `type`                 | `"string"`، `"number"`، `"boolean"`، `"enum"`، `"url"` یا `"json"` |
| `label`، `description` | متن‌های فرم                                                        |
| `required`             | اگر ویژگی نوشته نشده باشد، مشکل گزارش می‌شود                       |
| `default`              | مقدار آن در کامپوننت تازه                                          |
| `options`              | گزینه‌های یک `enum`                                                |
| `dir`                  | جهت فیلد متنی                                                      |
| `multiline`            | استفاده از فیلد متنی بزرگ‌تر                                       |

مقدار ویژگی‌ها دادهٔ ساده است. `count={3}` کار می‌کند، ولی `count={getCount()}` هیچ‌وقت اجرا نمی‌شود.

## محتوای داخل کامپوننت {#content-inside-a-component}

جای محتوا را با `data-rst-slot="children"` مشخص کنید:

```ts
const note: MdxComponentSpec = {
  name: "Note",
  kind: "flow",
  hasChildren: true,
  defaultChildren: "Write the note here.",
  render: () => `<aside class="rst-note"><div data-rst-slot="children"></div></aside>`,
};
```

در حالت دیداری، نویسنده محتوا را همان‌جا ویرایش می‌کند.

در رشتهٔ HTML فقط کلاس‌هایی باقی می‌مانند که نامشان با `rst-` شروع شود. اگر به کلاس‌های دیگر یا استایل درون‌خطی نیاز دارید، یک المان برگردانید.

## به‌روزرسانی و پاکسازی {#update-and-clean-up}

`mount` برای کامپوننت‌هایی مناسب است که state خودشان را دارند و می‌تواند `update` و `destroy` برگرداند:

```ts
const counter: MdxComponentSpec = {
  name: "Counter",
  kind: "text",
  hasChildren: false,
  props: { start: { type: "number", default: 0 } },
  mount(element, context) {
    const draw = (start: unknown) => (element.textContent = `Count: ${start ?? 0}`);
    draw(context.props.start);
    return {
      update: (next) => void draw(next.props.start),
      destroy: () => element.replaceChildren(),
    };
  },
};
```

برای React از [`reactComponent`](/fa/integrate/react#react-components-in-documents) استفاده کنید.

هر دو تابع `props`، `children`، `dir`، `locale` و `target` را می‌گیرند. `target` هنگام ویرایش `"editor"` و در خروجی نهایی `"render"` است.

## کامپوننت‌های ثبت‌نشده {#components-you-didn-t-register}

این کامپوننت‌ها در سند حفظ می‌شوند و داخل یک قاب، همراه با هشدار، نمایش داده می‌شوند. اگر می‌خواهید خطا محسوب شوند، `features.unknownComponents` را `false` کنید.
