import { storageGet, storageSet } from "./dom";

export type SiteTheme = "light" | "dark";
const KEY = "raasta.site.theme";
const media = matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<(t: SiteTheme) => void>();

const explicit = (): SiteTheme | null => {
  const v = storageGet(KEY);
  return v === "light" || v === "dark" ? v : null;
};

export const theme = (): SiteTheme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function apply(next: SiteTheme): void {
  if (next === theme() && document.documentElement.dataset.theme) return;
  document.documentElement.dataset.theme = next;
  for (const fn of listeners) fn(next);
}

export function setTheme(next: SiteTheme): void {
  // Choosing the system theme again returns to "follow the system".
  storageSet(KEY, next === (media.matches ? "dark" : "light") ? null : next);
  apply(next);
}

export function onThemeChange(fn: (t: SiteTheme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initTheme(): void {
  apply(explicit() ?? (media.matches ? "dark" : "light"));
  media.addEventListener("change", () => {
    if (!explicit()) apply(media.matches ? "dark" : "light");
  });
}
