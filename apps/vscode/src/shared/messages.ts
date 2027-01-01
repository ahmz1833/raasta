import type { Locale } from "@raasta/editor";

const en = {
  outline: "Outline",
  outlineEmpty: "No headings yet",
  toggleSection: "Toggle subsections of {0}",
  linkRefused: "Raasta can't open this link: {0}",
  linkMissing: "File not found: {0}",
  editRefused: "Your last change to {0} was not applied because the file can't be edited.",
  imageType: "Only image files can be added.",
  imageUnsaved: "Save this document first. Images are stored next to it.",
  imageFailed: "The image could not be saved: {0}",
  largeFile: "{0} is large, so editing in Raasta may be slow.",
  openInTextEditor: "Open in Text Editor",
  changesTitle: "{0} (Changes)",
  changesNone: "Open a Markdown or MDX file or its text diff first.",
  changesNoGit: "{0} is not in a Git repository, so there is nothing to compare it with.",
  changesNew: "{0} is not in the last commit, so there is nothing to compare it with.",
  changesLarge: "{0} is too large to compare in Raasta. Use the text diff.",
  changesUnreadable: "{0} can't be compared because one of the two versions can't be opened.",
};

const fa: typeof en = {
  outline: "سرفصل‌ها",
  outlineEmpty: "هنوز سرفصلی نیست",
  toggleSection: "باز و بسته کردن زیرعنوان‌های {0}",
  linkRefused: "راستا نمی‌تواند این پیوند را باز کند: {0}",
  linkMissing: "فایل پیدا نشد: {0}",
  editRefused: "آخرین تغییر شما در {0} اعمال نشد، چون این فایل قابل ویرایش نیست.",
  imageType: "فقط فایل‌های تصویری را می‌توان افزود.",
  imageUnsaved: "ابتدا این سند را ذخیره کنید. تصویرها کنار آن ذخیره می‌شوند.",
  imageFailed: "تصویر ذخیره نشد: {0}",
  largeFile: "{0} حجیم است و ویرایش آن در راستا ممکن است کند باشد.",
  openInTextEditor: "باز کردن در ویرایشگر متن",
  changesTitle: "{0} (تغییرات)",
  changesNone: "ابتدا یک فایل Markdown یا MDX یا مقایسهٔ متنی آن را باز کنید.",
  changesNoGit: "{0} در مخزن گیت نیست و نسخه‌ای برای مقایسه ندارد.",
  changesNew: "{0} در آخرین کامیت نیست و نسخه‌ای برای مقایسه ندارد.",
  changesLarge: "{0} برای مقایسه در راستا بیش از حد حجیم است. از مقایسهٔ متنی استفاده کنید.",
  changesUnreadable: "{0} را نمی‌توان مقایسه کرد، چون یکی از دو نسخه باز نمی‌شود.",
};

export function message(locale: Locale, key: keyof typeof en, ...values: string[]): string {
  return (locale === "fa" ? fa : en)[key].replace(/\{(\d)\}/g, (_, i: string) => values[Number(i)] ?? "");
}
