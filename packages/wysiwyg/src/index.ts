import { uxCss } from "./ux/index.js";
import { wysiwygCoreCss } from "./styles.js";

export { schema, nodes, marks, type RaastaSchema } from "./schema.js";
export type { SourceMap, BridgeOptions } from "./bridge/types.js";
export { mdastToDoc, docToMdast, docToMarkdown, parseMarkdownFragment, serializeSlice } from "./bridge/index.js";
export { directionIconPath } from "./ux/icons.js";
export { createWysiwygEngine } from "./engine.js";
export { wysiwygCoreCss } from "./styles.js";
export { cleanPastedHtml, looksLikeMarkdown } from "./plugins/paste.js";
export type { WysiwygPluginContext, UxModule } from "./ux/contract.js";

export const wysiwygCss: string = wysiwygCoreCss + uxCss;
