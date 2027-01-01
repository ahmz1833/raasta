import type { EditorController, EditorOptions } from "@raasta/core";
import { createEditor as create } from "./controller.js";

export * from "@raasta/core";
export {
  editorCss,
  buildEditorCss,
  injectStyles,
  themeFromCssVariables,
  applyTheme,
  VSCODE_THEME,
  type EditorCssOptions,
  type InjectStylesOptions,
} from "./styles.js";
export { revealHeading } from "./controller.js";
export { computeOverflow } from "./toolbar.js";
export { createPreviewOutline, type PreviewOutlineOptions } from "./preview-outline.js";
export { outlineCss } from "./outline-css.js";
export { extractHeadings, type Heading } from "./outline.js";

export function createEditor(target: HTMLElement, options?: EditorOptions): EditorController {
  return create(target, options);
}
