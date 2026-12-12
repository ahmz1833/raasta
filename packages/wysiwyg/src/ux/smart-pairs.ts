/**
 * Auto-closing pairs. Characters are inserted literally: `(` stays U+0028 in
 * RTL text and the Unicode bidi algorithm mirrors its glyph, so nothing is
 * ever swapped by hand here.
 *
 * `$` is deliberately not auto-paired (prices like `$5`); inline math is
 * produced by the `$x$` input rule or by typing `$` over a selection.
 * Backticks pair mid-line only, so typing a ``` fence at the start of a
 * block stays natural.
 */
import { AllSelection, Plugin, PluginKey, TextSelection, type Command, type EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "./contract.js";
import { charAfter, charBefore, features, inCodeContext, types } from "./util.js";

export const PAIRS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  "«": "»",
  "“": "”",
  "‘": "’",
  '"': '"',
  "'": "'",
  "`": "`",
};

const CLOSERS = new Set(Object.values(PAIRS));
/** A pair is only opened when the next character would not glue onto it. */
const OPEN_BEFORE = /^$|[\s)\]}»"'.,;:!?،؛؟]/u;
const WORD_CHAR = /[\p{L}\p{N}‌‍]/u;

interface PairsState {
  /** Positions of closing characters inserted by auto-pairing. */
  closers: number[];
}

export const smartPairsKey = new PluginKey<PairsState>("rst-smart-pairs");

export function isTrackedCloser(state: EditorState, pos: number, char?: string): boolean {
  const s = smartPairsKey.getState(state);
  if (!s || !s.closers.includes(pos)) return false;
  const actual = charAfter(state, pos);
  return char ? actual === char : CLOSERS.has(actual);
}

function handleInput(view: EditorView, from: number, to: number, text: string, ctx: WysiwygPluginContext): boolean {
  const state = view.state;
  if (text.length !== 1 || !features(ctx).smartPairs || view.composing || !view.editable) return false;
  // Select All includes the document boundaries, where inline marks and text cannot be inserted.
  if (state.selection instanceof AllSelection && from === 0 && to === state.doc.content.size) {
    const inner = TextSelection.between(state.selection.$from, state.selection.$to);
    if (!(inner instanceof TextSelection) || inner.empty) return false;
    ({ from, to } = inner);
  }
  const $from = state.doc.resolve(from);
  if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
  const t = types(state.schema);

  if (from !== to) {
    const $to = state.doc.resolve(to);
    if (!$to.parent.inlineContent || $to.parent.type.spec.code) return false;
    const selection = (doc: EditorState["doc"], offset: number) => state.selection.anchor > state.selection.head
      ? TextSelection.create(doc, to + offset, from + offset)
      : TextSelection.create(doc, from + offset, to + offset);
    if (text === "`") {
      const tr = state.tr.addMark(from, to, t.code.create());
      view.dispatch(tr.setSelection(selection(tr.doc, 0)).removeStoredMark(t.code));
      return true;
    }
    if (text === "$") {
      if (!features(ctx).math || !$from.sameParent($to)) return false;
      const tex = state.doc.textBetween(from, to, " ", " ");
      const node = t.math_inline.create({ tex });
      const tr = state.tr.replaceWith(from, to, node);
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + node.nodeSize)));
      return true;
    }
    const close = PAIRS[text];
    if (!close) return false;
    const tr = state.tr.insertText(close, to).insertText(text, from);
    view.dispatch(tr.setSelection(selection(tr.doc, 1)));
    return true;
  }

  if (inCodeContext(state, from)) return false;

  if (CLOSERS.has(text) && isTrackedCloser(state, from, text)) {
    const tr = state.tr.setSelection(TextSelection.create(state.doc, from + 1));
    view.dispatch(tr.setMeta(smartPairsKey, { remove: from }));
    return true;
  }

  const close = PAIRS[text];
  if (!close) return false;
  const before = charBefore(state, from);
  const after = charAfter(state, from);
  if (!OPEN_BEFORE.test(after)) return false;
  if (text === close) {
    // Apostrophes inside words (don't, l'été) and doubled quotes are literal.
    if (WORD_CHAR.test(before) || before === text) return false;
    if (text === "`" && $from.parentOffset === 0) return false;
  }
  const tr = state.tr.insertText(text + close, from, to);
  tr.setSelection(TextSelection.create(tr.doc, from + 1));
  view.dispatch(tr.setMeta(smartPairsKey, { add: from + 1 }));
  return true;
}

export function createSmartPairsPlugin(ctx: WysiwygPluginContext): Plugin<PairsState> {
  return new Plugin<PairsState>({
    key: smartPairsKey,
    state: {
      init: () => ({ closers: [] }),
      apply(tr, prev, _old, next) {
        const meta = tr.getMeta(smartPairsKey) as { add?: number; remove?: number } | undefined;
        if (!tr.docChanged && !tr.selectionSet && !meta) return prev;
        let closers = prev.closers;
        if (tr.docChanged) {
          closers = [];
          for (const p of prev.closers) {
            const r = tr.mapping.mapResult(p, 1);
            if (!r.deletedAfter) closers.push(r.pos);
          }
        }
        if (meta?.remove != null) closers = closers.filter((p) => p !== meta.remove);
        if (meta?.add != null) closers = [...closers, meta.add];
        if (closers.length && tr.selectionSet) {
          // Forget pairs once the cursor leaves their textblock.
          const { $head } = next.selection;
          const start = $head.start();
          const end = $head.end();
          closers = closers.filter((p) => p >= start && p < end);
        }
        return closers === prev.closers ? prev : { closers };
      },
    },
    props: {
      handleKeyDown(view, event) {
        const sel = view.state.selection;
        if (sel.empty || !(sel instanceof TextSelection || sel instanceof AllSelection)) return false;
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !PAIRS[event.key]) return false;
        return handleInput(view, sel.from, sel.to, event.key, ctx);
      },
      handleTextInput: (view, from, to, text) => handleInput(view, from, to, text, ctx),
    },
  });
}

/** Backspace between an empty pair deletes both halves. */
export function deleteEmptyPair(ctx: WysiwygPluginContext): Command {
  return (state, dispatch) => {
    if (!features(ctx).smartPairs) return false;
    const { empty, from } = state.selection;
    if (!empty || inCodeContext(state, from)) return false;
    const before = charBefore(state, from);
    const close = PAIRS[before];
    if (!close || charAfter(state, from) !== close) return false;
    if (dispatch) dispatch(state.tr.delete(from - 1, from + 1));
    return true;
  };
}
