import { en, type MessageKey } from "./en";
import { fa } from "./fa";
import { $$, storageGet, storageSet } from "../lib/dom";

export type SiteLocale = "en" | "fa";
export type { MessageKey };

const STORAGE_KEY = "raasta.site.locale";
const listeners = new Set<(l: SiteLocale) => void>();
let current: SiteLocale = readInitialLocale();

function readInitialLocale(): SiteLocale {
  const fromUrl = new URLSearchParams(location.search).get("lang");
  if (fromUrl === "fa" || fromUrl === "en") return fromUrl;
  return storageGet(STORAGE_KEY) === "fa" ? "fa" : "en";
}

export const locale = (): SiteLocale => current;
export const isRtl = (): boolean => current === "fa";

export function t(key: MessageKey, l: SiteLocale = current): string {
  return (l === "fa" ? fa[key] : undefined) ?? en[key];
}

/** Renders copy with `⟦code⟧` spans as isolated LTR `<code>` (no HTML parsing). */
export function richText(el: Element, text: string): void {
  const parts = text.split(/⟦([^⟧]*)⟧/);
  el.replaceChildren(
    ...parts.map((part, i) => {
      if (i % 2 === 0) return document.createTextNode(part);
      const code = document.createElement("code");
      code.dir = "ltr";
      code.textContent = part;
      return code;
    }),
  );
}

export const plain = (text: string): string => text.replace(/[⟦⟧]/g, "");

export function applyStatic(root: ParentNode = document): void {
  for (const el of $$("[data-i18n]", root)) richText(el, t(el.dataset.i18n as MessageKey));
  for (const el of $$("[data-i18n-attr]", root)) {
    for (const pair of el.dataset.i18nAttr!.split(",")) {
      const [attr, key] = pair.split(":").map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, plain(t(key as MessageKey)));
    }
  }
  for (const link of $$('a[href^="docs/"]', root)) {
    const page = link.getAttribute("href")!.replace(/^docs\/(fa\/)?/, "");
    link.setAttribute("href", `docs/${current === "fa" ? "fa/" : ""}${page}`);
  }
}

function applyDocument(): void {
  const html = document.documentElement;
  html.lang = current;
  html.dir = current === "fa" ? "rtl" : "ltr";
  const titleKey = (document.body?.dataset.titleKey as MessageKey | undefined) ?? "meta.title";
  document.title = t(titleKey);
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("meta.description"));
}

export function setLocale(next: SiteLocale): void {
  if (next === current) return;
  current = next;
  storageSet(STORAGE_KEY, next);
  const url = new URL(location.href);
  if (next === "en") url.searchParams.delete("lang");
  else url.searchParams.set("lang", next);
  history.replaceState(history.state, "", url);
  applyDocument();
  applyStatic();
  for (const fn of listeners) fn(next);
}

export function onLocaleChange(fn: (l: SiteLocale) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** First run: English is already in the static HTML, so only a non-default locale needs a pass. */
export function initI18n(): void {
  applyDocument();
  if (current !== "en") applyStatic();
  document.documentElement.classList.remove("i18n-pending");
}
