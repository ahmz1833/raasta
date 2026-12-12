#!/usr/bin/env node
// Deterministic generator for fixtures/long-article.mdx.
// No dependencies and no randomness beyond a fixed-seed PRNG: running it
// twice must produce byte-identical output.
//
// Usage: node fixtures/scripts/gen-long.mjs [outFile]

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SEED = 0x1403_2024;
const TARGET_LINES = 2400;

// mulberry32: tiny, fast, deterministic 32-bit PRNG.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(SEED);
const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;

const ZWNJ = "‌";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const toFa = (s) => String(s).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]).replace(/\./g, "٫");
const num = (n) => (chance(0.6) ? toFa(n) : String(n));

// ---------------------------------------------------------------------------
// Vocabulary. "~" inside Persian strings is replaced by a real ZWNJ.
// ---------------------------------------------------------------------------

const z = (s) => (Array.isArray(s) ? s.map(z) : s.replaceAll("~", ZWNJ));

const TERMS = [
  "React", "CodeMirror", "ProseMirror", "micromark", "mdast", "Vite", "TypeScript",
  "Unicode", "BiDi", "ZWNJ", "KaTeX", "WebAssembly", "Service Worker", "IndexedDB",
  "Vitest", "Playwright", "ESLint", "Node.js", "pnpm", "MDX", "GFM", "CommonMark",
  "Web Worker", "Intl.Segmenter", "ResizeObserver", "CSS Grid", "Shadow DOM",
];

const CODES = [
  "`parse()`", "`serialize()`", "`EditorView`", "`dir=\"rtl\"`", "`npm run build`",
  "`pnpm test`", "`createPipeline`", "`unicode-bidi: isolate`", "`Intl.Segmenter`",
  "`\\u200c`", "`requestAnimationFrame`", "`useMemo`", "`mdxJsxFlowElement`",
  "`text-align: start`", "`position.start.line`", "`data-source-line`",
];

const BOLDS = z([
  "**نیم~فاصله**", "**جهت متن**", "**کارایی**", "**امنیت**", "**سازگاری**",
  "**دسترس~پذیری**", "**تجربهٔ کاربری**", "**درخت نحو**", "**آزمون خودکار**",
]);

const LINK_TEXTS = z(["مستندات", "این مقاله", "راهنمای رسمی", "مخزن کد", "بحث مربوط", "پیش~نویس استاندارد"]);
const LINK_PATHS = ["docs/bidi", "guide/zwnj", "blog/performance", "rfc/0042", "issues/128", "spec/mdx"];

const INLINE_MATH = [
  "$O(n \\log n)$", "$O(1)$", "$n^2$", "$\\frac{a}{b}$", "$\\sqrt{n}$", "$x_i$",
  "$\\sum_{i=1}^{n} i$", "$2^{10} = 1024$", "$\\Delta t$", "$p \\approx 0.95$",
];

const BADGES = [
  '<Badge color="green">جدید</Badge>', '<Badge color="blue">آزمایشی</Badge>',
  '<Badge color="red">منسوخ</Badge>', '<Badge color="gray">داخلی</Badge>',
];

// Sentence templates. Slots: @T term, @C code, @N number, @P percent,
// @B bold, @L link, @M inline math, @G badge, @Y year.
const SENTENCES = z([
  "در این بخش به بررسی @T می~پردازیم و نشان می~دهیم چرا برای متن فارسی اهمیت دارد.",
  "@T در نسخهٔ @N تغییرات مهمی داشته که بر @B تأثیر مستقیم می~گذارد.",
  "اگر تابع @C را بدون پیکربندی صدا بزنید، خروجی ممکن است با انتظار شما متفاوت باشد.",
  "طبق اندازه~گیری~های ما، حدود @P از زمان بارگذاری صرف تجزیهٔ سند می~شود.",
  "برای جزئیات بیشتر @L را ببینید؛ آنجا مثال~های کامل~تری آمده است.",
  "پیچیدگی زمانی این الگوریتم @M است و برای سندهای بزرگ مشکلی ایجاد نمی~کند.",
  "@T در کنار سال فرضی @Y آمده است. این تاریخ فقط یک مثال است و اعتبار ندارد.",
  "کاربران فارسی~زبان معمولاً با @B مشکل دارند، به~ویژه وقتی متن انگلیسی در میان جمله می~آید.",
  "ما در آزمون~ها از @T استفاده کردیم و @N سناریوی مختلف را بررسی کردیم.",
  "نکتهٔ مهم این است که @C همیشه باید پیش از رندر نهایی اجرا شود.",
  "آیا می~توان بدون @T هم به همین نتیجه رسید؟ پاسخ کوتاه «بله» است، اما هزینه دارد.",
  "این قابلیت @G است و ممکن است در نسخه~های بعدی تغییر کند.",
  "هر بار که کاربر کلیدی را فشار می~دهد، تنها بخش تغییرکرده دوباره پردازش می~شود (incremental parsing).",
  "در سندی با @N خط، زمان پاسخ ویرایشگر باید زیر @N میلی~ثانیه بماند.",
  "پرانتزها و علائم نگارشی در کنار کلمات انگلیسی (مثل @T) گاهی جابه~جا نمایش داده می~شوند.",
  "«@T» را نباید با ابزارهای مشابه اشتباه گرفت؛ رویکرد آن کاملاً متفاوت است.",
  "خروجی @C یک درخت است که هر گره آن موقعیت دقیق خود را در متن اصلی می~داند.",
  "ما تصمیم گرفتیم @B را در اولویت قرار دهیم، حتی اگر به قیمت کمی کندی تمام شود.",
  "در مرورگرهای قدیمی~تر، پشتیبانی از @T ناقص است و باید جایگزین در نظر گرفت.",
  "میانگین زمان تجزیه در آزمون~های ما @N میلی~ثانیه بود که برای ویرایش زنده کافی است.",
  "نسبت خطا به کل درخواست~ها @M بود، یعنی تقریباً هیچ خطای جدی~ای ثبت نشد.",
  "کتابخانه~ها و ابزارهای زیادی برای این کار وجود دارند، اما بیشترشان @B را نادیده می~گیرند.",
  "@C را می~توان در پیکربندی غیرفعال کرد، ولی توصیه نمی~کنیم.",
  "این رفتار در @T و @T یکسان نیست؛ تفاوت~ها را در جدول زیر آورده~ایم.",
]);

const SECTION_TITLES = z([
  "مقدمه", "پیشینهٔ مسئله", "معماری کلی", "تجزیه~گر و درخت نحو", "جهت متن و BiDi",
  "نیم~فاصله و تایپوگرافی", "کارایی و بهینه~سازی", "آزمون~ها", "امنیت و پاک~سازی",
  "کامپوننت~های سفارشی", "ریاضیات و KaTeX", "جدول~ها", "دسترس~پذیری",
  "استقرار و انتشار", "تجربهٔ کاربری", "Plugins و افزونه~ها", "مهاجرت از نسخهٔ قبلی",
  "پرسش~های رایج", "نقشهٔ راه", "جمع~بندی",
]);

const SUB_TITLES = z([
  "تعریف مسئله", "راه~حل پیشنهادی", "جزئیات پیاده~سازی", "محدودیت~ها", "نمونهٔ عملی",
  "مقایسه با رقبا", "نتایج اندازه~گیری", "نکته~های تکمیلی", "API مرجع", "حالت~های مرزی",
  "Benchmark نتایج", "خطاهای رایج",
]);

const LIST_ITEMS = z([
  "پشتیبانی کامل از @T", "بهبود @B در حالت WYSIWYG", "رفع خطای مربوط به @C",
  "افزودن @N آزمون جدید", "کاهش حجم بسته به اندازهٔ @P", "سازگاری با @T",
  "مستندسازی فارسی برای @C", "بازنویسی بخش @B", "@T به عنوان وابستگی اختیاری",
  "حذف کدهای منسوخ مربوط به @T",
]);

const CALLOUT_TYPES = ["note", "tip", "warning", "info", "danger", "quote"];
const CALLOUT_TITLES = z(["", "", " نکته", " توجه کنید", " یادآوری", " Pro tip", " پیش از ادامه"]);

const MATH_BLOCKS = [
  ["T(n) = 2T\\left(\\frac{n}{2}\\right) + O(n) \\implies T(n) = O(n \\log n)"],
  ["\\text{throughput} = \\frac{\\text{ops}}{\\text{sec}}"],
  ["\\begin{aligned}", "\\mu &= \\frac{1}{n} \\sum_{i=1}^{n} x_i \\\\", "\\sigma^2 &= \\frac{1}{n} \\sum_{i=1}^{n} (x_i - \\mu)^2", "\\end{aligned}"],
  ["P(A \\mid B) = \\frac{P(B \\mid A) \\, P(A)}{P(B)}"],
  ["\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix} \\begin{pmatrix} x \\\\ y \\end{pmatrix} = \\begin{pmatrix} x \\\\ y \\end{pmatrix}"],
  ["\\int_0^{\\infty} e^{-\\lambda t} \\, dt = \\frac{1}{\\lambda}"],
];

const CODE_SNIPPETS = [
  (n) => ["ts", [
    z(`// تابع کمکی شمارهٔ ${n}: تشخیص جهت خط`),
    `export function detectDir${n}(line: string): "rtl" | "ltr" {`,
    `  const stripped = line.replace(/^(#{1,6}\\s|[-*+]\\s|\\d+\\.\\s|>\\s?)+/, "");`,
    `  const m = /[\\u0590-\\u08FF]|[A-Za-z]/.exec(stripped);`,
    `  return m && /[A-Za-z]/.test(m[0]) ? "ltr" : "rtl";`,
    `}`,
  ]],
  (n) => ["js", [
    z(`// نمونهٔ ${n}: جایگزینی ی و ک عربی`),
    `const normalize${n} = (s) =>`,
    `  s.replace(/\\u064A/g, "\\u06CC").replace(/\\u0643/g, "\\u06A9");`,
    ``,
    z(`console.log(normalize${n}("كتاب علي")); // «کتاب علی»`),
  ]],
  (n) => ["python", [
    z(`# اسکریپت ${n}: شمارش نیم~فاصله~ها`),
    `def count_zwnj_${n}(text: str) -> int:`,
    `    return text.count("\\u200c")`,
    ``,
    z(`print(count_zwnj_${n}("می~خواهم کتاب~ها را بخوانم"))`),
  ]],
  (n) => ["bash", [
    z(`# مرحلهٔ ${n}: ساخت و آزمون`),
    `pnpm install --frozen-lockfile`,
    `pnpm -r build`,
    `pnpm -r test -- --run`,
    z(`echo "مرحلهٔ ${n} تمام شد"`),
  ]],
  (n) => ["json", [
    `{`,
    `  "id": ${n},`,
    z(`  "title": "پیکربندی نمونهٔ ${n}",`),
    `  "features": { "math": true, "callouts": true, "allowEsm": false },`,
    `  "locale": "fa"`,
    `}`,
  ]],
  (n) => ["css", [
    z(`/* سبک ${n}: جداسازی کد درون~خطی */`),
    `.rst-content code {`,
    `  unicode-bidi: isolate;`,
    `  direction: ltr;`,
    `}`,
  ]],
  (n) => ["tsx", [
    z(`// کامپوننت نمونهٔ ${n}`),
    `export function Example${n}() {`,
    z(`  return <Editor defaultValue="# سلام" preset="obsidian" dir="rtl" />;`),
    `}`,
  ]],
];

// ---------------------------------------------------------------------------
// Block generators. Each returns an array of lines (no trailing blank).
// ---------------------------------------------------------------------------

let codeCounter = 0;

function fill(template) {
  return template.replace(/@([TCNPBLMGY])/g, (_, k) => {
    switch (k) {
      case "T": return pick(TERMS);
      case "C": return pick(CODES);
      case "N": return num(int(2, 500));
      case "P": return chance(0.5) ? `${toFa(int(5, 95))}٪` : `${int(5, 95)}%`;
      case "B": return pick(BOLDS);
      case "L": return `[${pick(LINK_TEXTS)}](https://example.com/${pick(LINK_PATHS)})`;
      case "M": return pick(INLINE_MATH);
      case "G": return pick(BADGES);
      case "Y": return chance(0.5) ? toFa(int(1390, 1403)) : String(int(2012, 2024));
      default: return k;
    }
  });
}

function paragraph() {
  const n = int(2, 5);
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(fill(pick(SENTENCES)));
  // Occasionally break a paragraph across source lines (soft breaks).
  if (chance(0.3)) return parts;
  return [parts.join(" ")];
}

function bulletList() {
  const lines = [];
  const n = int(3, 6);
  for (let i = 0; i < n; i++) {
    lines.push(`- ${fill(pick(LIST_ITEMS))}`);
    if (chance(0.25)) {
      const m = int(1, 3);
      for (let j = 0; j < m; j++) lines.push(`  - ${fill(pick(LIST_ITEMS))}`);
    }
  }
  return lines;
}

function orderedList() {
  const start = chance(0.2) ? int(2, 5) : 1;
  const n = int(3, 6);
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(`${start + i}. ${fill(pick(LIST_ITEMS))}`);
  return lines;
}

function taskList() {
  const n = int(3, 5);
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(`- [${chance(0.5) ? "x" : " "}] ${fill(pick(LIST_ITEMS))}`);
  return lines;
}

function table() {
  const rows = int(3, 7);
  const lines = [
    z("| سناریو | Engine | زمان (ms) | حافظه (MB) | وضعیت |"),
    "| :--- | :---: | ---: | ---: | :---: |",
  ];
  const scen = z(["سند کوتاه", "سند بلند", "جدول بزرگ", "ریاضی سنگین", "تایپ سریع", "چسباندن متن", "تغییر حالت", "بارگذاری اولیه"]);
  const engines = ["CM6", "ProseMirror", "`mdast`", "Worker"];
  const status = ["✅", "⚠️", "❌", z("✅ پایدار")];
  for (let i = 0; i < rows; i++) {
    const ms = (rand() * 200).toFixed(1);
    const mb = int(4, 180);
    lines.push(`| ${pick(scen)} | ${pick(engines)} | ${num(ms)} | ${num(mb)} | ${pick(status)} |`);
  }
  return lines;
}

function codeBlock() {
  codeCounter++;
  const [lang, body] = pick(CODE_SNIPPETS)(codeCounter);
  return ["```" + lang, ...body, "```"];
}

function mathBlock() {
  return ["$$", ...pick(MATH_BLOCKS), "$$"];
}

function callout() {
  const type = pick(CALLOUT_TYPES);
  const fold = chance(0.2) ? pick(["-", "+"]) : "";
  const lines = [`> [!${type}]${fold}${pick(CALLOUT_TITLES)}`];
  const n = int(1, 3);
  for (let i = 0; i < n; i++) lines.push(`> ${fill(pick(SENTENCES))}`);
  if (chance(0.3)) {
    lines.push(">");
    lines.push(`> - ${fill(pick(LIST_ITEMS))}`);
    lines.push(`> - ${fill(pick(LIST_ITEMS))}`);
  }
  return lines;
}

function component() {
  const kind = pick(["alert", "alert", "tabs", "figure", "video"]);
  if (kind === "alert") {
    const type = pick(["info", "warning", "danger"]);
    const title = pick(z(["نکتهٔ مهم", "هشدار", "توجه: تغییر رفتار", "خطر حذف داده"]));
    return [`<Alert type="${type}" title="${title}">`, "", ...paragraph(), "", ...bulletList(), "", "</Alert>"];
  }
  if (kind === "tabs") {
    return [
      "<Tabs>",
      '<Tab label="TypeScript">',
      "",
      ...codeBlockOf("ts"),
      "",
      "</Tab>",
      z('<Tab label="توضیح فارسی">'),
      "",
      ...paragraph(),
      "",
      "</Tab>",
      "</Tabs>",
    ];
  }
  if (kind === "figure") {
    const id = int(1, 40);
    return [
      `<Figure src="https://example.com/img/fig-${id}.png" caption="${z(`شکل ${toFa(id)}: نمودار مقایسهٔ کارایی`)}">`,
      "",
      fill(pick(SENTENCES)),
      "",
      "</Figure>",
    ];
  }
  const id = int(1, 20);
  return [`<Video src="https://example.com/video/demo-${id}.mp4" title="${z(`ویدیوی آموزشی شمارهٔ ${toFa(id)}`)}" />`];
}

function codeBlockOf(lang) {
  for (;;) {
    codeCounter++;
    const [l, body] = pick(CODE_SNIPPETS)(codeCounter);
    if (l === lang) return ["```" + l, ...body, "```"];
  }
}

const BLOCKS = [
  [paragraph, 10], [bulletList, 3], [orderedList, 2], [taskList, 1], [table, 2],
  [codeBlock, 3], [mathBlock, 2], [callout, 2], [component, 2],
];
const BLOCK_TOTAL = BLOCKS.reduce((s, [, w]) => s + w, 0);

function randomBlock() {
  let r = rand() * BLOCK_TOTAL;
  for (const [fn, w] of BLOCKS) {
    if ((r -= w) < 0) return fn();
  }
  return paragraph();
}

// ---------------------------------------------------------------------------
// Document assembly.
// ---------------------------------------------------------------------------

const out = [];
const push = (lines) => {
  if (out.length) out.push("");
  out.push(...lines);
};

push([z("# ساخت یک ویرایشگر MDX برای زبان فارسی: تجربه~ها و درس~ها")]);
push([z("این مقالهٔ طولانی برای آزمودن کارایی ویرایشگر در سندهای بزرگ ساخته شده است. متن آن به~صورت قطعی (deterministic) از یک مولد با بذر ثابت تولید می~شود، پس هر بار دقیقاً یکسان است.")]);
push(paragraph());

let section = 0;
while (out.length < TARGET_LINES) {
  const title = SECTION_TITLES[section % SECTION_TITLES.length];
  const round = Math.floor(section / SECTION_TITLES.length);
  section++;
  push([`## ${title}${round ? ` (${toFa(round + 1)})` : ""}`]);
  push(paragraph());
  const subs = int(2, 4);
  for (let s = 0; s < subs; s++) {
    push([`### ${pick(SUB_TITLES)}`]);
    const blocks = int(3, 6);
    for (let b = 0; b < blocks; b++) push(randomBlock());
  }
}

push(["---"]);
push([z("پایان مقاله. اگر این متن را تا اینجا خواندید، ویرایشگر احتمالاً از پس سندهای بزرگ برمی~آید.")]);

const text = out.join("\n") + "\n";
const target = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "long-article.mdx");
writeFileSync(target, text, "utf8");
console.log(`wrote ${target} (${out.length} lines, ${Buffer.byteLength(text)} bytes)`);
