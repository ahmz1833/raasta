import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { openLinkSafely } from "@raasta/core";
import { enclosing, treeUpTo } from "./syntax.js";

const BARE_URL = /(?:https?:\/\/|www\.)[^\s<>()"'«»]+/g;

/** The link target under `pos`: a Markdown link/autolink destination or a bare URL in prose. */
export function linkAt(state: EditorState, pos: number): string | null {
  const tree = treeUpTo(state, pos);
  const url = enclosing(tree, pos, pos, "URL");
  if (url) return state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "");
  const link = enclosing(tree, pos, pos, new Set(["Link", "Image"]));
  if (link) {
    const cursor = link.node.getChild("URL");
    if (cursor) return state.sliceDoc(cursor.from, cursor.to).replace(/^<|>$/g, "");
  }
  const line = state.doc.lineAt(pos);
  for (const m of line.text.matchAll(BARE_URL)) {
    const from = line.from + m.index;
    if (pos >= from && pos <= from + m[0].length) return m[0].replace(/[.,:;!?؟،]+$/, "");
  }
  return null;
}

/** Mod-click follows links through the host hook, like every desktop Markdown editor. */
export function linkClickExtension(hook: () => ((href: string) => void) | undefined) {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0 || !(event.metaKey || event.ctrlKey)) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null) return false;
      const href = linkAt(view.state, pos);
      if (!href) return false;
      const full = href.startsWith("www.") ? `https://${href}` : href;
      if (!openLinkSafely(full, hook(), view.dom.ownerDocument.defaultView)) return false;
      event.preventDefault();
      return true;
    },
  });
}
