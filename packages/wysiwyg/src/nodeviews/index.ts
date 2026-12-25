import type { NodeViewConstructor } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { CalloutView } from "./callout.js";
import { CodeIslandView, ISLAND_TYPES } from "./code-island.js";
import { ComponentBlockView, ComponentInlineView } from "./component.js";
import { ImageView } from "./image.js";
import { blockView, bulletListView, ListItemView, orderedListView } from "./list-item.js";
import { MathInlineView } from "./math-inline.js";
import { RawInlineView } from "./raw-inline.js";

export { CodeIslandView, islandArrowPlugin, ISLAND_TYPES, COMMON_LANGUAGES } from "./code-island.js";
export { ComponentBlockView, ComponentInlineView, componentFocusPlugin, openEditorFor } from "./component.js";
export { CalloutView, CALLOUT_KINDS } from "./callout.js";
export { ImageView } from "./image.js";
export { ListItemView } from "./list-item.js";
export { MathInlineView } from "./math-inline.js";
export { RawInlineView } from "./raw-inline.js";
export { sanitizeHtml } from "./sanitize.js";
export { renderTex } from "./katex.js";

/** Fresh constructor map; passing a new object to `setProps` makes PM rebuild every node view. */
export function createNodeViews(pctx: WysiwygPluginContext): Record<string, NodeViewConstructor> {
  const views: Record<string, NodeViewConstructor> = {
    paragraph: blockView,
    heading: blockView,
    blockquote: blockView,
    table_cell: blockView,
    table_header: blockView,
    callout: (node, view, getPos) => new CalloutView(node, view, getPos, pctx),
    component_block: (node, view, getPos) => new ComponentBlockView(node, view, getPos, pctx),
    component_inline: (node, view, getPos) => new ComponentInlineView(node, view, getPos, pctx),
    image: (node, view, getPos) => new ImageView(node, view, getPos, pctx),
    bullet_list: bulletListView,
    ordered_list: orderedListView,
    list_item: (node, view, getPos) => new ListItemView(node, view, getPos, pctx),
    math_inline: (node, view, getPos) => new MathInlineView(node, view, getPos, pctx),
    raw_inline: (node, view, getPos) => new RawInlineView(node, view, getPos, pctx),
  };
  for (const type of ISLAND_TYPES) views[type] = (node, view, getPos, _decorations, inner) => new CodeIslandView(node, view, getPos, pctx, inner);
  return views;
}
