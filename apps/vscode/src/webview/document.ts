import { outlineCss } from "@raasta/editor";
import { buildRendererCss, type RenderOptions } from "@raasta/renderer";
import type { PageBases, ViewSettings } from "../shared/protocol.js";
import { imageUrl } from "./paths.js";
import { themeKind } from "./theme.js";

interface DocumentPage extends PageBases {
  format: "md" | "mdx";
  locale: "en" | "fa";
  view: ViewSettings;
}

const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";

/** Get a page ready to show a rendered document. */
export function preparePage(root: HTMLElement, name: string, init: DocumentPage): void {
  const style = document.createElement("style");
  style.nonce = nonce;
  style.textContent = buildRendererCss(new URL("./fonts", import.meta.url).href) + outlineCss;
  // After the default styles of VS Code, whose cascade layer would otherwise win.
  document.head.append(style);
  root.classList.add(name);
  root.lang = init.locale;
  root.style.colorScheme = themeKind();
  applyView(root, init.view);
}

export const renderOptions = (init: DocumentPage): RenderOptions => ({
  format: init.format,
  // Valid in the user's own files. Raasta shows such code as text and never runs it.
  pipeline: { allowEsm: true, allowExpressions: true },
  locale: init.locale,
  mermaidStyle: init.view.mermaidStyle,
  justifyParagraphs: init.view.justifyParagraphs,
  theme: themeKind(),
  styleNonce: nonce,
  resolveUrl: (url) => imageUrl(url, init.documentBase, init.workspaceBase),
});

export function changedRenderOptions(previous: ViewSettings, next: ViewSettings): RenderOptions | null {
  const { justifyParagraphs, mermaidStyle } = next;
  if (previous.justifyParagraphs === justifyParagraphs && previous.mermaidStyle === mermaidStyle) return null;
  return { justifyParagraphs, mermaidStyle };
}

export function applyView(root: HTMLElement, { zoom, lineSpacing, fontFamily, codeFontFamily }: ViewSettings): void {
  root.style.setProperty("--rst-zoom", String(zoom));
  root.style.setProperty("--rst-line-spacing", String(lineSpacing));
  // An empty value removes the variable, and Raasta then uses the theme's font.
  root.style.setProperty("--rst-content-font", fontFamily);
  root.style.setProperty("--rst-content-font-mono", codeFontFamily);
}
