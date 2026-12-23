import { applyTheme, themeFromCssVariables, VSCODE_THEME } from "@raasta/editor";
import type { SyntaxMessage, WebviewMessage } from "../shared/protocol.js";

type Post = (message: WebviewMessage) => void;

export const themeKind = () => {
  const { classList } = document.body;
  return classList.contains("vscode-light") || classList.contains("vscode-high-contrast-light") ? "light" : "dark";
};

const THEME: Record<string, string> = {
  ...VSCODE_THEME,
  // Prose needs to be a little larger than code. This keeps Raasta's 16px at VS Code's default of 14px.
  "font-size": "calc(var(--vscode-editor-font-size, 14px) * 1.143)",
  "ui-font-size": "--vscode-font-size",
  // The bundled Vazirmatn covers Arabic script only, so Latin text gets VS Code's font.
  "font-sans": '"Vazirmatn", var(--vscode-font-family)',
};

let root: HTMLElement | null = null;
let syntax: Record<string, string> = {};

const themeId = () => document.body.dataset.vscodeThemeId ?? "";
export const requestSyntax = (post: Post) => post({ type: "theme", id: themeId() });

/** Take the colors of code, which can arrive before the page has anything to color. */
export function applySyntax({ themeId: id, colors }: SyntaxMessage): void {
  if (id !== themeId()) return;
  for (const name of Object.keys(syntax)) if (!(name in colors)) root?.style.removeProperty(name);
  syntax = colors;
  if (root) applyTheme(root, colors);
}

/** Most colors follow through CSS variables. The light/dark choice and the colors of code need help. */
export function watchTheme(element: HTMLElement, post: Post, onKind: (kind: "light" | "dark") => void): void {
  root = element;
  applyTheme(root, themeFromCssVariables(THEME));
  applyTheme(root, syntax);
  let kind: "light" | "dark" = themeKind();
  let id = themeId();
  new MutationObserver(() => {
    if (themeId() !== id) {
      id = themeId();
      requestSyntax(post);
    }
    if (themeKind() === kind) return;
    kind = themeKind();
    onKind(kind);
  }).observe(document.body, { attributes: true, attributeFilter: ["class", "data-vscode-theme-id"] });
}
