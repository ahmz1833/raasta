import { detectDocumentDirection } from "@raasta/core";

export function pageNumberLanguage(value: string, contentLanguage: string) {
  const fallback = /^fa(?:-|$)/i.test(contentLanguage) ? "rtl" : "ltr";
  return detectDocumentDirection(value, fallback) === "rtl" ? "persian" : "english";
}
