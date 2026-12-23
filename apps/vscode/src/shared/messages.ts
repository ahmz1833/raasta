import type { Locale } from "@raasta/editor";

const en = {
  linkRefused: "Raasta can't open this link: {0}",
  linkMissing: "File not found: {0}",
  editRefused: "Your last change to {0} was not applied because the file can't be edited.",
  imageType: "Only image files can be added.",
  imageUnsaved: "Save this document first. Images are stored next to it.",
  imageFailed: "The image could not be saved: {0}",
  largeFile: "{0} is large, so editing in Raasta may be slow.",
  openInTextEditor: "Open in Text Editor",
};

const fa: typeof en = {
  linkRefused: "راستا نمی‌تواند این پیوند را باز کند: {0}",
  linkMissing: "فایل پیدا نشد: {0}",
  editRefused: "آخرین تغییر شما در {0} اعمال نشد، چون این فایل قابل ویرایش نیست.",
  imageType: "فقط فایل‌های تصویری را می‌توان افزود.",
  imageUnsaved: "ابتدا این سند را ذخیره کنید. تصویرها کنار آن ذخیره می‌شوند.",
  imageFailed: "تصویر ذخیره نشد: {0}",
  largeFile: "{0} حجیم است و ویرایش آن در راستا ممکن است کند باشد.",
  openInTextEditor: "باز کردن در ویرایشگر متن",
};

export function message(locale: Locale, key: keyof typeof en, ...values: string[]): string {
  return (locale === "fa" ? fa : en)[key].replace(/\{(\d)\}/g, (_, i: string) => values[Number(i)] ?? "");
}
