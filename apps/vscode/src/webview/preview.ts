import { buildRendererCss, createPreview, type PreviewHandle } from "@raasta/renderer";
import type { PreviewInitMessage, PreviewMessage, ViewSettings, WebviewMessage } from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { headingSlug, imageUrl, linkAnchor } from "./paths.js";
import { applySyntax, requestSyntax, themeKind, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<{ topLine: number }>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";
const root = document.getElementById("root")!;

let preview: PreviewHandle | null = null;

/** Change how the document looks and stay at the same place in it. */
function restyle(change: () => void): void {
  const { dom } = preview!;
  const ratio = dom.scrollTop / dom.scrollHeight;
  change();
  dom.scrollTop = ratio * dom.scrollHeight;
}

function applyView({ zoom, lineSpacing, fontFamily, codeFontFamily }: ViewSettings): void {
  root.style.setProperty("--rst-zoom", String(zoom));
  root.style.setProperty("--rst-line-spacing", String(lineSpacing));
  // An empty value removes the variable, and Raasta then uses the theme's font.
  root.style.setProperty("--rst-content-font", fontFamily);
  root.style.setProperty("--rst-content-font-mono", codeFontFamily);
}

function followLink(href: string): void {
  if (!href.startsWith("#")) return post({ type: "openLink", href });
  const { dom } = preview!;
  preview!.flush();
  const anchor = linkAnchor(href);
  const target =
    // Footnotes have ids. Headings are found by their text.
    [...dom.querySelectorAll("[id]")].find((el) => el.id.toLowerCase() === anchor) ??
    [...dom.querySelectorAll("h1, h2, h3, h4, h5, h6")].find((el) => headingSlug(el.textContent) === anchor);
  target?.scrollIntoView({ block: "start" });
}

function start(init: PreviewInitMessage): void {
  const style = document.createElement("style");
  style.nonce = nonce;
  style.textContent = buildRendererCss(new URL("./fonts", import.meta.url).href);
  // After the default styles of VS Code, whose cascade layer would otherwise win.
  document.head.append(style);

  root.classList.add("raasta-preview");
  root.lang = init.locale;
  root.style.colorScheme = themeKind();
  applyView(init.view);
  const created = createPreview(root, {
    format: init.format,
    // Valid in the user's own files. Raasta shows such code as text and never runs it.
    pipeline: { allowEsm: true, allowExpressions: true },
    locale: init.locale,
    theme: themeKind(),
    styleNonce: nonce,
    resolveUrl: (url) => imageUrl(url, init.documentBase, init.workspaceBase),
  });
  preview = created;
  watchTheme(root, post, (theme) => {
    root.style.colorScheme = theme;
    restyle(() => created.setOptions({ theme }));
  });
  created.update(toLf(init.text));
  created.flush();

  const saved = vscode.getState();
  if (saved) created.scrollToLine(saved.topLine);
  let saving: ReturnType<typeof setTimeout> | undefined;
  created.onScroll((topLine) => {
    clearTimeout(saving);
    saving = setTimeout(() => vscode.setState({ topLine }), 300);
  });
  root.addEventListener("click", (e) => {
    const link = (e.target as Element).closest("a[href]");
    if (!link) return;
    e.preventDefault();
    followLink(link.getAttribute("href")!);
  });
  // The arrow keys and Page Down scroll whatever has the focus.
  if (document.hasFocus()) created.dom.focus();
}

window.addEventListener("message", ({ data }: MessageEvent<PreviewMessage>) => {
  switch (data.type) {
    case "init":
      return preview ? undefined : start(data);
    case "text":
      return preview?.update(toLf(data.text));
    case "syntax":
      return applySyntax(data);
    case "locale":
      if (!preview) return;
      root.lang = data.locale;
      return restyle(() => preview!.setOptions({ locale: data.locale }));
    case "view":
      return preview ? restyle(() => applyView(data.view)) : undefined;
  }
});

window.addEventListener("focus", (e) => {
  if (e.target === window && document.activeElement === document.body) preview?.dom.focus();
});

// VS Code would undo the last edit of the document, which a preview must never change.
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.keyCode === 90 || e.keyCode === 89)) e.stopPropagation();
});

requestSyntax(post);
post({ type: "ready" });
