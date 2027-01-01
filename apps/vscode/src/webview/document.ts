import { buildRendererCss, type RenderOptions } from "@raasta/renderer";
import type { PageBases, ViewSettings } from "../shared/protocol.js";
import { headingSlug, imageUrl, linkAnchor } from "./paths.js";
import { themeKind } from "./theme.js";

interface DocumentPage extends PageBases {
  format: "md" | "mdx";
  locale: "en" | "fa";
  view: ViewSettings;
}

const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";

/** Get a page ready to show a rendered document. */
export function preparePage(root: HTMLElement, name: string, init: DocumentPage, onLink: (href: string) => void): void {
  const style = document.createElement("style");
  style.nonce = nonce;
  style.textContent = buildRendererCss(new URL("./fonts", import.meta.url).href);
  // After the default styles of VS Code, whose cascade layer would otherwise win.
  document.head.append(style);
  root.classList.add(name);
  root.lang = init.locale;
  root.style.colorScheme = themeKind();
  applyView(root, init.view);
  root.addEventListener("click", (e) => {
    const link = (e.target as Element).closest("a[href]");
    if (!link) return;
    e.preventDefault();
    onLink(link.getAttribute("href")!);
  });
}

export const renderOptions = (init: DocumentPage): RenderOptions => ({
  format: init.format,
  // Valid in the user's own files. Raasta shows such code as text and never runs it.
  pipeline: { allowEsm: true, allowExpressions: true },
  locale: init.locale,
  justifyParagraphs: init.view.justifyParagraphs,
  theme: themeKind(),
  styleNonce: nonce,
  resolveUrl: (url) => imageUrl(url, init.documentBase, init.workspaceBase),
});

export function applyView(root: HTMLElement, { zoom, lineSpacing, fontFamily, codeFontFamily }: ViewSettings): void {
  root.style.setProperty("--rst-zoom", String(zoom));
  root.style.setProperty("--rst-line-spacing", String(lineSpacing));
  // An empty value removes the variable, and Raasta then uses the theme's font.
  root.style.setProperty("--rst-content-font", fontFamily);
  root.style.setProperty("--rst-content-font-mono", codeFontFamily);
}

export function renderedHeadings(dom: HTMLElement) {
  return [...dom.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")];
}

export function scrollToAnchor(dom: HTMLElement, href: string): void {
  const anchor = linkAnchor(href);
  const target =
    // Footnotes have ids. Headings are found by their text.
    [...dom.querySelectorAll("[id]")].find((el) => el.id.toLowerCase() === anchor) ??
    renderedHeadings(dom).find((el) => headingSlug(el.textContent) === anchor);
  target?.scrollIntoView({ block: "start" });
}
