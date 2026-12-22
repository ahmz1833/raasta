import type { MessageKey } from "../i18n";

/** The sentence shown in the hero BiDi strip: Persian + English + code + punctuation. */
export const HERO_STRIP_TEXT = "ویرایشگر Raasta با تابع `render(doc)` متن‌های دوزبانه را دقیق می‌چیند.";

interface KeyBeat {
  key: string;
  labelKey: MessageKey;
  snippet: string;
}

export const AUTOTYPE_BEATS: KeyBeat[] = [
  { key: "Shift+Space", labelKey: "hero.keyZwnj", snippet: "\n\n**می‌توانید** همین‌جا بنویسید — " },
  { key: "`code`", labelKey: "hero.keyBold", snippet: "کد `align()` " },
  { key: "> ", labelKey: "hero.keyQuote", snippet: "و نیم‌فاصله‌ها سر جایشان می‌مانند." },
];

/** Default rich MDX document for the hero editor and the Lab welcome view. */
export const WELCOME_DOC = `# به راستا خوش آمدید

**راستا** یک ویرایشگر مارک‌داون و MDX است که از روز اول برای **فارسی** و متن‌های دوزبانه ساخته شده است. می‌توانید عبارت‌های انگلیسی مثل \`createEditor()\`، فرمول‌هایی مانند $E = mc^2$ و نیم‌فاصله‌ها (مثل «می‌نویسد» و «کتاب‌ها») را بدون بهم‌ریختگی در کنار هم بنویسید.

<Note tone="info" title="زنده و تعاملی">
این سند داخل خودِ ویرایشگر راستا باز است. با کلید <Kbd>Shift</Kbd> + <Kbd>Space</Kbd> نیم‌فاصله بزنید، با <Kbd>/</Kbd> منوی بلوک‌ها را باز کنید، یا از نوار ابزار به نمای **کد** و **دوبخشی** بروید.
</Note>

## ویژگی‌های آماده برای نوشتن

- [x] جداسازی خودکار کدها، نشانی‌ها و پرانتزها در متن راست‌به‌چپ
- [x] حفظ بلوک‌های دست‌نخورده هنگام رفت‌وبرگشت بین WYSIWYG و Source
- [ ] این خط را ویرایش کنید یا یک خط تازه با \`# \` و \`> \` بنویسید
`;

export type BugId = "parens" | "cursor" | "caret" | "newline" | "zwnj" | "paste" | "prefix";

export interface BugCase {
  id: BugId;
  titleKey: MessageKey;
  bodyKey: MessageKey;
  /** Mode for the Raasta side (source shows Markdown prefixes/ZWNJ clearly; wysiwyg shows rich isolation). */
  mode: "wysiwyg" | "source";
  /** Text loaded in both the plain browser field and Raasta. */
  text: string;
  showInvisibles?: boolean;
  /** Optional Arabic text to paste when the user clicks "Paste Arabic text into both". */
  pasteSample?: string;
}

export const ARABIC_PASTE_SAMPLE =
  "اين يك متن عربي با حروف ي و ك است كه در كد `const key = 'ي'` و پیوند https://example.com/كتاب/عليكم دست‌نخورده می‌ماند.";

export const BUG_CASES: Record<BugId, BugCase> = {
  parens: {
    id: "parens",
    titleKey: "persian.parens.title",
    bodyKey: "persian.parens.body",
    mode: "wysiwyg",
    text: `برای چاپ خروجی، تابع \`print()\` را صدا بزنید (نسخهٔ 2.4).

در عبارت $f(x) = x^2 + 1$ پرانتزها نباید به سمت اشتباه بپرند!

اگر نام بسته \`@raasta/editor\` باشد، علامت‌های کناری سر جای خود می‌مانند.`,
  },
  cursor: {
    id: "cursor",
    titleKey: "persian.cursor.title",
    bodyKey: "persian.cursor.body",
    mode: "wysiwyg",
    text: `مستندات کامل در نشانی https://ahmz1833.github.io/raasta/ قرار دارد.

برای اجرای ویرایشگر از دستور \`pnpm dev\` در پوشهٔ \`raasta\` استفاده کنید.`,
  },
  caret: {
    id: "caret",
    titleKey: "persian.caret.title",
    bodyKey: "persian.caret.body",
    mode: "wysiwyg",
    text: `سلام React دنیا

GitHub میزبان این پروژه است و کد آن را می‌بینید در GitHub`,
  },
  newline: {
    id: "newline",
    titleKey: "persian.newline.title",
    bodyKey: "persian.newline.body",
    mode: "wysiwyg",
    text: `Raasta resolves direction per block.

اما در فیلد سادهٔ مرورگر، چون خط اول انگلیسی است، این پاراگراف فارسی هم به چپ تراز می‌شود!

You can mix English and Persian paragraphs freely.

و هر بند به جهت واقعی خودش نمایش داده می‌شود.`,
  },
  zwnj: {
    id: "zwnj",
    titleKey: "persian.zwnj.title",
    bodyKey: "persian.zwnj.body",
    mode: "source",
    showInvisibles: true,
    text: `واژه‌هایی مثل «می‌نویسد»، «کتاب‌ها» و «درخت‌های پاییزی» به نیم‌فاصله نیاز دارند.

این‌جا بین «می» و «روم» کلیک کنید و Shift+Space را بزنید: میروم`,
  },
  paste: {
    id: "paste",
    titleKey: "persian.paste.title",
    bodyKey: "persian.paste.body",
    mode: "wysiwyg",
    text: "دکمهٔ بالا را بزنید تا متن دارای ي و ك در هر دو طرف چسبانده شود.",
    pasteSample: ARABIC_PASTE_SAMPLE,
  },
  prefix: {
    id: "prefix",
    titleKey: "persian.prefix.title",
    bodyKey: "persian.prefix.body",
    mode: "source",
    text: `- \`npm install\` برای نصب بستهٔ فارسی استفاده می‌شود
- [raasta](https://github.com/ahmz1833/raasta) یک ویرایشگر دوزبانه است
> **React** و Web Component هر دو پشتیبانی می‌شوند`,
  },
};

export const XRAY_SAMPLES: string[] = [
  "تابع `print()` خروجی را در کنسول (نسخه 2.0) چاپ می‌کند.",
  "صفحهٔ https://ahmz1833.github.io/raasta/ را ببینید.",
  "کتاب‌های فارسی با نیم‌فاصله (می‌نویسد) زیباترند.",
  "معادلهٔ $f(x) = x^2 + 1$ برای $x > 0$ برقرار است.",
];

export type TourStepId = "modes" | "input" | "tables" | "math" | "mdx" | "security" | "assets" | "formats";

export const TOUR_DOCS: Record<TourStepId, string> = {
  modes: `# سه حالت، یک سند

در حالت **WYSIWYG** طبیعی بنویسید، در حالت **کد** کنترل دقیق بر مارک‌داون داشته باشید و در حالت **دوبخشی** هر دو را هم‌زمان ببینید.

> بلوک‌هایی که ویرایش نکرده‌اید، بایت‌به‌بایت از متن اصلی حفظ می‌شوند.

\`\`\`ts
import { createEditor } from "@raasta/editor";
createEditor(el, { mode: "split", locale: "fa" });
\`\`\``,

  input: `# قواعد ورودی زنده

در خط خالی پایین یکی از این‌ها را تایپ کنید و نتیجه را درجا ببینید:

- \`# \` برای تیتر، \`> \` برای نقل‌قول و \`- [ ] \` برای فهرست کارها
- \`**پررنگ**\`، \`*کج*\` و \`\`\` برای بلوک کد
- بلافاصله پس از تبدیل، کلید **Backspace** آن را به متن خام برمی‌گرداند

`,

  tables: `# جدول‌های دوزبانه

با کلید **Tab** میان خانه‌ها حرکت کنید و هر ستون را مستقل تراز کنید:

| ویژگی | بسته | وضعیت |
| :--- | :---: | ---: |
| جداسازی BiDi | \`@raasta/core\` | آماده |
| ویرایش WYSIWYG | \`@raasta/wysiwyg\` | آماده |
| نمایش KaTeX | \`@raasta/renderer\` | $100\\%$ |
`,

  math: `# فرمول‌های ریاضی و نمودارهای Mermaid

روی هر فرمول کلیک کنید تا همان‌جا ویرایشش کنید. معادلهٔ درجه دوم $ax^2 + bx + c = 0$ دارای ریشه‌های زیر است:

$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

بلوک‌های \`mermaid\` نیز به‌صورت زنده در WYSIWYG و پیش‌نمایش رسم می‌شوند:

\`\`\`mermaid
graph TD
  A["نویسنده (Author)"] --> B["تجزیه‌گر @raasta/core"]
  B --> C["ProseMirror WYSIWYG"]
  B --> D["پیش‌نمایش KaTeX + Mermaid"]
\`\`\``,

  mdx: `# کامپوننت‌های MDX با فرم ویژگی‌ها

روی دکمهٔ ویژگی‌ها در بالای هر کامپوننت کلیک کنید تا فرم اعتبارسنجی‌شدهٔ آن باز شود:

<Note tone="success" title="بدون اجرای کد دلخواه">
ویژگی‌های کامپوننت تنها مقادیر لفظی و اعتبارسنجی‌شده می‌پذیرند و خروجی MDX تمیز تولید می‌کنند.
</Note>

<Stat value="۹۹٫۴٪" label="دقت رفت‌وبرگشت در سطح بلوک" trend="up" />

کلید <Kbd>Ctrl</Kbd> + <Kbd>B</Kbd> برای پررنگ کردن متن است.`,

  security: `# امن از پایه

هر HTML خام از پالایهٔ فهرست مجاز می‌گذرد و نشانی‌های خطرناک حذف می‌شوند:

- پیوند امن: [گیت‌هاب راستا](https://github.com/ahmz1833/raasta)
- پیوند خطرناک مسدود می‌شود: [کلیک آزمایشی](javascript:alert(1))

<Note tone="warning" title="پالایش خودکار">
عبارت‌های \`import\` / \`export\` و \`{expressions}\` هرگز در زمان اجرا \`eval\` نمی‌شوند؛ فقط در صورت نیاز حفظ می‌گردند.
</Note>`,

  assets: `# فضای ذخیره‌سازی خودتان

تصویری را روی ویرایشگر رها کنید، بچسبانید یا دکمهٔ **شبیه‌سازی بارگذاری** را بزنید تا پیشرفت واقعی \`AssetAdapter\` را ببینید.

پس از پایان بارگذاری، تصویر به‌صورت خودکار در همین سند درج می‌شود.`,

  formats: `# یک موتور، دو قالب

در حالت **MDX** می‌توانید کامپوننت بنویسید؛ در حالت **Markdown (.md)** نویسه‌های \`{\`، \`}\` و \`<\` متن معمولی هستند و بدون خطا ذخیره می‌شوند.

<Note tone="info" title="تعویض قالب با یک گزینه">
از نوار بالا میان <code>.mdx</code> و <code>.md</code> جابه‌جا شوید.
</Note>`,
};

export const TOUR_FORMAT_MD_DOC = `# مستندات سادهٔ Markdown (.md)

در حالت \`.md\` دیگر نیازی به فرار دادن آکولاد نیست: الگوهایی مثل \`{{user.name}}\` یا شرط \`a < b\` متن معمولی محسوب می‌شوند.

- سازگار با CommonMark و GFM
- جدول، فهرست کارها و فرمول ریاضی همچنان فعال‌اند
- خروجی کاملاً سازگار با README و گیت‌هاب
`;

export const PRESET_DOC = `# پنج شخصیت، یک موتور

این همان سند است؛ فقط **پیش‌تنظیم** ویرایشگر عوض می‌شود. از کارت‌های بالا یکی را انتخاب کنید تا نوار ابزار، منوها و چیدمان تغییر کنند.

## ساختار بخش‌ها

> راستا از یک پیش‌تنظیم شروع می‌کند و به شما اجازه می‌دهد هر گزینه را جداگانه بازنویسی کنید.

### نکتهٔ کاربردی

در پیش‌تنظیم‌های **یادداشت** و **تمرکز**، تایپ کردن \`/\` منوی بلوک‌ها را باز می‌کند و انتخاب متن، منوی شناور را نشان می‌دهد.`;

export const FIT_DOC = `# واکنش‌گرا به ظرف خودش

دستگیرهٔ کناری را بکشید و ببینید چطور زیر **۷۲۰ پیکسل** نمای دوبخشی به زبانه‌های **کد / پیش‌نمایش** تبدیل می‌شود و دکمه‌های نوار ابزار در منوی «بیشتر» جمع می‌شوند.

- مناسب برای کشوهای کناری و مودال‌ها
- بدون وابستگی به عرض کل پنجرهٔ مرورگر

<Note tone="info" title="متغیرهای CSS">
پالت پایین را تغییر دهید تا همین ویرایشگر زنده رنگ عوض کند.
</Note>`;
