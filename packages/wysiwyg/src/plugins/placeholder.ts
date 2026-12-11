import type { Node as PMNode } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";

export const placeholderPluginKey = new PluginKey<{ focused: boolean }>("rst-placeholder");

function isDocEmpty(doc: PMNode): boolean {
  if (doc.childCount !== 1) return false;
  const only = doc.firstChild!;
  return only.isTextblock && only.content.size === 0;
}

/**
 * Placeholder on an empty document, plus an Obsidian-like hint on the empty
 * paragraph holding the cursor (only when the slash menu exists to back it).
 */
export function placeholderPlugin(pctx: WysiwygPluginContext): Plugin {
  return new Plugin<{ focused: boolean }>({
    key: placeholderPluginKey,
    state: {
      init: () => ({ focused: false }),
      apply: (tr, value) => (tr.getMeta(placeholderPluginKey) as { focused: boolean } | undefined) ?? value,
    },
    props: {
      decorations(state) {
        const o = pctx.getOptions();
        const { doc, selection } = state;
        if (isDocEmpty(doc)) {
          const text = o.placeholder || pctx.engine.t("placeholder");
          const node = doc.firstChild!;
          return DecorationSet.create(doc, [
            Decoration.node(0, node.nodeSize, { class: "rst-placeholder rst-empty", "data-placeholder": text }),
          ]);
        }
        const focused = placeholderPluginKey.getState(state)?.focused;
        if (!focused || o.readOnly || !o.chrome.slashMenu || !selection.empty) return null;
        const $from = selection.$from;
        const parent = $from.parent;
        if (parent.type.name !== "paragraph" || parent.content.size !== 0 || $from.depth !== 1) return null;
        const start = $from.before();
        return DecorationSet.create(doc, [
          Decoration.node(start, start + parent.nodeSize, { class: "rst-placeholder rst-empty-hint", "data-placeholder": pctx.engine.t("placeholder.emptyBlock") }),
        ]);
      },
      handleDOMEvents: {
        focus(view) {
          view.dispatch(view.state.tr.setMeta(placeholderPluginKey, { focused: true }));
          return false;
        },
        blur(view) {
          view.dispatch(view.state.tr.setMeta(placeholderPluginKey, { focused: false }));
          return false;
        },
      },
    },
  });
}
