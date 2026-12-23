import type { EditorOptions } from "@raasta/editor";

/** Live examples, with the parts that differ on the Persian pages in `faDemos`. */
export const demos = {
  intro: {
    format: "md",
    mode: "wysiwyg",
    layout: { minHeight: "14rem" },
    value: `## Try it here

This is a live editor. Select some text, type \`/\` for a menu of blocks, or switch modes in the toolbar.

سلام! این یک متن **فارسی** با کلمه‌هایی مثل React و Vue است.

- [x] Read the introduction
- [ ] Write something
`,
  },
  bidi: {
    format: "md",
    mode: "wysiwyg",
    contentLanguage: "fa",
    layout: { minHeight: "10rem" },
    value: `امروز با React و TypeScript یک ویرایشگر ساختیم.

This paragraph is English, with a Persian word: راستا.

می‌نویسم، نمی‌خواهم، کتاب‌ها
`,
  },
  compact: {
    preset: "compact",
    format: "md",
    placeholder: "Write a comment…",
  },
} satisfies Record<string, EditorOptions>;

export const faDemos: Record<keyof typeof demos, EditorOptions> = {
  intro: {
    value: `## همین‌جا امتحان کنید

این یک ویرایشگر واقعی است. متنی را انتخاب کنید، برای دیدن منوی بلوک‌ها \`/\` بزنید یا حالت را از نوار ابزار عوض کنید.

راستا متن **فارسی** را در کنار کلمه‌هایی مثل React و Vue درست نمایش می‌دهد.

- [x] خواندن معرفی
- [ ] نوشتن چند خط
`,
  },
  bidi: {
    value: `امروز با React و TypeScript یک ویرایشگر ساختیم.

This paragraph is English, with a Persian word: راستا.

می‌نویسم، نمی‌خواهم، کتاب‌ها
`,
  },
  compact: { placeholder: "دیدگاهتان را بنویسید…" },
};
