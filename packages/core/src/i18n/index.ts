import type { Locale, Messages, MessagesOverride } from "../types.js";
import { en } from "./en.js";
import { fa } from "./fa.js";

export { en, fa };
export type { MessageKey } from "./en.js";

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_DIR: Record<Locale, "rtl" | "ltr"> = { fa: "rtl", en: "ltr" };

const catalogs: Record<Locale, Messages> = { en, fa };

export function getMessages(locale: Locale, overrides?: MessagesOverride): Messages {
  const base: Messages = { ...en, ...catalogs[locale] };
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) if (v != null) base[k] = v;
  }
  return base;
}

export function createTranslator(messages: Messages) {
  return (key: string, params?: Record<string, string | number>): string => {
    const raw = messages[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
  };
}

/** Pick a localized string from `string | { fa, en }` labels used in specs. */
export function localize(label: string | Partial<Record<Locale, string>> | undefined, locale: Locale): string {
  if (label == null) return "";
  if (typeof label === "string") return label;
  return label[locale] ?? label.en ?? Object.values(label)[0] ?? "";
}
