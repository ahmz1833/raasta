import { Plugin, PluginKey, type Command, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { INVISIBLE_CHARS, INVISIBLE_RE, ZWNJ } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { changedRanges, charAfter, charBefore, uxRefreshKey } from "./util.js";

interface InvisiblesState {
  decos: DecorationSet;
  /** User toggle; `null` defers to `features.showInvisibles`. */
  override: boolean | null;
  /** Last seen feature flag, so a live option change resets the override. */
  flag: boolean;
  enabled: boolean;
}

export const invisiblesKey = new PluginKey<InvisiblesState>("rst-invisibles");

const TOGGLE = "toggle";

function scan(doc: PMNode, from: number, to: number, out: Decoration[]): void {
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    const text = node.text ?? "";
    const re = new RegExp(INVISIBLE_RE.source, "g");
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const at = pos + m.index;
      if (at < from || at >= to) continue;
      const name = INVISIBLE_CHARS[m[0]] ?? "other";
      out.push(Decoration.inline(at, at + 1, { class: "rst-invisible", "data-char": name }, { rstInvisible: true }));
    }
  });
}

function full(doc: PMNode): DecorationSet {
  const out: Decoration[] = [];
  scan(doc, 0, doc.content.size, out);
  return DecorationSet.create(doc, out);
}

function incremental(decos: DecorationSet, tr: Transaction): DecorationSet {
  let next = decos.map(tr.mapping, tr.doc);
  const ranges = changedRanges(tr);
  if (!ranges.length) return next;
  const remove: Decoration[] = [];
  const add: Decoration[] = [];
  for (const r of ranges) {
    for (const d of next.find(r.from, r.to)) if (d.from >= r.from && d.to <= r.to) remove.push(d);
    scan(tr.doc, r.from, r.to, add);
  }
  if (remove.length) next = next.remove(remove);
  if (add.length) next = next.add(tr.doc, add);
  return next;
}

export function createInvisiblesPlugin(ctx: WysiwygPluginContext): Plugin<InvisiblesState> {
  return new Plugin<InvisiblesState>({
    key: invisiblesKey,
    state: {
      init(_config, state) {
        const flag = ctx.getOptions().features.showInvisibles;
        return { decos: flag ? full(state.doc) : DecorationSet.empty, override: null, flag, enabled: flag };
      },
      apply(tr, prev) {
        const flag = ctx.getOptions().features.showInvisibles;
        let override = prev.override;
        if (flag !== prev.flag) override = null;
        if (tr.getMeta(invisiblesKey) === TOGGLE) override = !prev.enabled;
        const enabled = override ?? flag;
        if (enabled !== prev.enabled || (enabled && tr.getMeta(uxRefreshKey))) {
          return { decos: enabled ? full(tr.doc) : DecorationSet.empty, override, flag, enabled };
        }
        if (enabled && tr.docChanged) return { decos: incremental(prev.decos, tr), override, flag, enabled };
        if (override === prev.override && flag === prev.flag) return prev;
        return { ...prev, override, flag };
      },
    },
    props: {
      decorations: (state) => invisiblesKey.getState(state)?.decos ?? null,
      attributes: (state): Record<string, string> =>
        invisiblesKey.getState(state)?.enabled ? { "data-invisibles": "true" } : {},
    },
  });
}

export function invisiblesEnabled(state: EditorState, ctx: WysiwygPluginContext): boolean {
  return invisiblesKey.getState(state)?.enabled ?? ctx.getOptions().features.showInvisibles;
}

export const toggleInvisibles: Command = (state, dispatch) => {
  if (!invisiblesKey.getState(state)) return false;
  if (dispatch) dispatch(state.tr.setMeta(invisiblesKey, TOGGLE).setMeta("addToHistory", false));
  return true;
};

export const insertZwnj: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.inlineContent) return false;
  if (dispatch) dispatch(state.tr.insertText(ZWNJ).scrollIntoView());
  return true;
};

export function nearZwnj(state: EditorState): boolean {
  const { from, to } = state.selection;
  return charBefore(state, from) === ZWNJ || charAfter(state, to) === ZWNJ;
}
