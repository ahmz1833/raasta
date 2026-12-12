import { InputRule, inputRules } from "prosemirror-inputrules";
import { TextSelection, type Command, type EditorState, type Plugin, type Transaction } from "prosemirror-state";
import { canJoin, findWrapping } from "prosemirror-transform";
import { Fragment, type Attrs, type Mark, type Node as PMNode, type NodeType } from "prosemirror-model";
import type { FeatureFlags } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { isTrackedCloser } from "./smart-pairs.js";
import { createTable } from "./table-model.js";
import { charAfter, features, findParent, isSafeUrl, parseDigits, types, type NodeTypes } from "./util.js";

type Handler = (state: EditorState, match: RegExpMatchArray, start: number, end: number, text: string) => Transaction | null;

const WORD_CHAR = /[\p{L}\p{N}\u200c\u200d_]/u;

function inputRulesPlugin(state: EditorState): Plugin | undefined {
  return state.plugins.find((p) => (p.spec as { isInputRules?: boolean }).isInputRules);
}

/**
 * Record `tr` as an input-rule transform so `undoInputRule` (Backspace) can
 * revert it. `from`/`to` are pre-transform positions that receive `text` back.
 */
export function markRevertible(state: EditorState, tr: Transaction, from: number, to: number, text: string): Transaction {
  const plugin = inputRulesPlugin(state);
  if (plugin) tr.setMeta(plugin, { transform: tr, from, to, text });
  return tr;
}

function wrapBlock(
  state: EditorState,
  start: number,
  end: number,
  type: NodeType,
  attrs: Attrs | null,
  join?: (node: PMNode) => boolean,
): Transaction | null {
  const tr = state.tr.delete(start, end);
  const $start = tr.doc.resolve(start);
  const range = $start.blockRange();
  const wrapping = range && findWrapping(range, type, attrs);
  if (!range || !wrapping) return null;
  tr.wrap(range, wrapping);
  const before = tr.doc.resolve(start - 1).nodeBefore;
  if (before && before.type === type && canJoin(tr.doc, start - 1) && (!join || join(before))) tr.join(start - 1);
  return tr;
}

function setItemChecked(tr: Transaction, t: NodeTypes, checked: boolean): void {
  const item = findParent(tr.selection.$from, (n) => n.type === t.list_item);
  if (item) tr.setNodeMarkup(item.pos, undefined, { ...item.node.attrs, checked });
}

/** Replace the textblock around `$pos` with `nodes`; returns false when the schema forbids it. */
export function replaceTextblock(tr: Transaction, pos: number, nodes: PMNode[]): boolean {
  const $pos = tr.doc.resolve(pos);
  const d = $pos.depth;
  if (d < 1) return false;
  const parent = $pos.node(d - 1);
  const index = $pos.index(d - 1);
  if (!parent.canReplace(index, index + 1, Fragment.from(nodes))) return false;
  tr.replaceWith($pos.before(d), $pos.after(d), nodes);
  return true;
}

function buildRules(ctx: WysiwygPluginContext, t: NodeTypes): InputRule[] {
  const rule = (match: RegExp, handler: Handler, cond?: (f: FeatureFlags) => boolean, undoable = true) =>
    new InputRule(
      match,
      (state, m, start, end, text) => {
        const f = features(ctx);
        if (!f.inputRules || (cond && !cond(f))) return null;
        return handler(state, m, start, end, text);
      },
      { inCodeMark: false, undoable },
    );

  /** Inline delimiter rule; group 1 = delimited run, group 2 = content. */
  const markRule = (
    match: RegExp,
    open: number,
    makeMark: (m: RegExpMatchArray) => Mark | null,
    cond?: (f: FeatureFlags) => boolean,
    guardNext?: RegExp,
  ) =>
    rule(
      match,
      (state, m, start, end, text) => {
        const run = m[1]!;
        const content = m[2]!;
        if (guardNext && guardNext.test(charAfter(state, end))) return null;
        const mark = makeMark(m);
        if (!mark) return null;
        const s = start + m[0].length - run.length;
        const tr = state.tr;
        let revertTo = end;
        if (isTrackedCloser(state, end, text)) {
          tr.delete(end, end + 1);
          revertTo = end + 1;
        }
        tr.delete(s + open + content.length, end);
        tr.delete(s, s + open);
        tr.addMark(s, s + content.length, mark);
        tr.removeStoredMark(mark.type);
        return markRevertible(state, tr, end, revertTo, text);
      },
      cond,
      false,
    );

  const headingRule = rule(/^(#{1,6})\s$/, (state, m, start, end) => {
    const $start = state.doc.resolve(start);
    if ($start.parent.type !== t.paragraph && $start.parent.type !== t.heading) return null;
    const idx = $start.index(-1);
    if (!$start.node(-1).canReplaceWith(idx, idx + 1, t.heading)) return null;
    const level = m[1]!.length;
    return state.tr.delete(start, end).setBlockType(start, start, t.heading, (n) => ({ level, dir: n.attrs.dir }));
  });

  const quoteRule = rule(/^\s*>\s$/, (state, _m, start, end) => wrapBlock(state, start, end, t.blockquote, null));

  const calloutRule = rule(
    /^\[!([A-Za-z]+)\]([+-]?)\s$/,
    (state, m, start, end) => {
      const $start = state.doc.resolve(start);
      const quote = $start.depth >= 2 ? $start.node(-1) : null;
      if (!quote || quote.type !== t.blockquote || $start.index(-1) !== 0) return null;
      const fold = m[2] === "+" ? "open" : m[2] === "-" ? "closed" : null;
      return state.tr
        .delete(start, end)
        .setNodeMarkup($start.before(-1), t.callout, { kind: m[1]!.toLowerCase(), title: null, fold, dir: quote.attrs.dir });
    },
    (f) => f.callouts,
  );

  const bulletRule = rule(/^\s*([-+*])\s$/, (state, m, start, end) =>
    wrapBlock(state, start, end, t.bullet_list, { bullet: m[1] }),
  );

  const orderedRule = rule(/^(\d{1,9}|[\u06f0-\u06f9]{1,9}|[\u0660-\u0669]{1,9})([.)])\s$/, (state, m, start, end) => {
    const order = parseDigits(m[1]!);
    return wrapBlock(
      state,
      start,
      end,
      t.ordered_list,
      { order, delimiter: m[2] },
      (node) => node.childCount + (node.attrs.order as number) === order,
    );
  });

  const taskRule = rule(
    /^\[([ xX]?)\]\s$/,
    (state, m, start, end) => {
      const checked = m[1] === "x" || m[1] === "X";
      const $start = state.doc.resolve(start);
      const item = $start.depth >= 2 ? $start.node(-1) : null;
      if (item && item.type === t.list_item && $start.index(-1) === 0) {
        if (item.attrs.checked != null) return null;
        return state.tr.delete(start, end).setNodeMarkup($start.before(-1), undefined, { ...item.attrs, checked });
      }
      const tr = wrapBlock(state, start, end, t.bullet_list, null, (n) => n.firstChild?.attrs.checked != null);
      if (tr) setItemChecked(tr, t, checked);
      return tr;
    },
    (f) => f.taskLists,
  );

  // `***` and `___` only convert on Enter: on type they would eat `***bold italic***`.
  const hrRule = rule(/^---$/, (state, _m, start, end) => {
    const $start = state.doc.resolve(start);
    if ($start.parent.type !== t.paragraph || $start.parent.content.size !== end - start) return null;
    const tr = state.tr;
    const before = $start.before();
    if (!replaceTextblock(tr, start, [t.horizontal_rule.create(), t.paragraph.create()])) return null;
    return tr.setSelection(TextSelection.create(tr.doc, before + 2));
  });

  const fenceRule = rule(
    /^```([\w+#.-]*)\s$/,
    (state, m, start, end) => {
      const $start = state.doc.resolve(start);
      if ($start.parent.type !== t.paragraph) return null;
      const idx = $start.index(-1);
      if (!$start.node(-1).canReplaceWith(idx, idx + 1, t.code_block)) return null;
      return state.tr.delete(start, end).setBlockType(start, start, t.code_block, { lang: m[1] ?? "" });
    },
    (f) => f.codeBlocks,
  );

  const strongStar = markRule(/(?:^|[^*\\])(\*\*([^*\s](?:[^*]*[^*\s])?)\*\*)$/, 2, () => t.strong.create());
  const strongUnderscore = markRule(
    /(?:^|[^\p{L}\p{N}_\\\u200c\u200d])(__([^_\s](?:[^_]*[^_\s])?)__)$/u,
    2,
    () => t.strong.create(),
    undefined,
    WORD_CHAR,
  );
  const emStar = markRule(/(?:^|[^*\\])(\*([^*\s](?:[^*]*[^*\s])?)\*)$/, 1, () => t.em.create());
  const emUnderscore = markRule(
    /(?:^|[^\p{L}\p{N}_\\\u200c\u200d])(_([^_\s](?:[^_]*[^_\s])?)_)$/u,
    1,
    () => t.em.create(),
    undefined,
    WORD_CHAR,
  );
  const strike = markRule(
    /(?:^|[^~\\])(~~([^~\s](?:[^~]*[^~\s])?)~~)$/,
    2,
    () => t.strike.create(),
    (f) => f.strikethrough,
  );
  const code = markRule(/(?:^|[^`\\])(`([^`]+)`)$/, 1, () => t.code.create());

  // Pandoc rules keep prices literal: no space inside the delimiters, no digit right after the closer.
  const mathInline = rule(
    /(?:^|[^$\\\d])(\$([^$\s](?:[^$]*[^$\s])?)\$)$/,
    (state, m, start, end, text) => {
      if (/\d/.test(charAfter(state, end))) return null;
      const run = m[1]!;
      const s = start + m[0].length - run.length;
      const node = t.math_inline.create({ tex: m[2] });
      const tr = state.tr.replaceWith(s, end, node);
      tr.setSelection(TextSelection.create(tr.doc, s + node.nodeSize));
      return markRevertible(state, tr, end, end, text);
    },
    (f) => f.math,
    false,
  );

  const link = rule(
    /(?:^|[^!\\])(\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\))$/,
    (state, m, start, end, text) => {
      const href = m[3]!;
      if (!isSafeUrl(href)) return null;
      const run = m[1]!;
      const label = m[2]!;
      const s = start + m[0].length - run.length;
      const tr = state.tr;
      let revertTo = end;
      if (isTrackedCloser(state, end, text)) {
        tr.delete(end, end + 1);
        revertTo = end + 1;
      }
      tr.delete(s + 1 + label.length, end);
      tr.delete(s, s + 1);
      tr.addMark(s, s + label.length, t.link.create({ href, title: m[4] ?? null }));
      tr.removeStoredMark(t.link);
      return markRevertible(state, tr, end, revertTo, text);
    },
    undefined,
    false,
  );

  const image = rule(
    /(?:^|[^\\])(!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\))$/,
    (state, m, start, end, text) => {
      const src = m[3]!;
      if (!isSafeUrl(src, { image: true })) return null;
      const run = m[1]!;
      const s = start + m[0].length - run.length;
      const tr = state.tr;
      let revertTo = end;
      if (isTrackedCloser(state, end, text)) {
        tr.delete(end, end + 1);
        revertTo = end + 1;
      }
      tr.replaceWith(s, end, t.image.create({ src, alt: m[2] ?? "", title: m[4] ?? null }));
      return markRevertible(state, tr, end, revertTo, text);
    },
    (f) => f.images,
    false,
  );

  const autolink = rule(
    /(?:^|[\s(«"'])(https?:\/\/[^\s<>]+)\s$/,
    (state, m, start, end, text) => {
      let url = m[1]!;
      url = url.replace(/[.,;:!?)\]»"'\u060c\u061b\u061f]+$/u, "");
      if (url.length < 10 || !isSafeUrl(url)) return null;
      const s = start + m[0].length - text.length - m[1]!.length;
      if (state.doc.rangeHasMark(s, s + url.length, t.link)) return null;
      return state.tr.addMark(s, s + url.length, t.link.create({ href: url })).insertText(text, end);
    },
    (f) => f.autolinks,
  );

  return [
    headingRule,
    quoteRule,
    calloutRule,
    taskRule,
    bulletRule,
    orderedRule,
    hrRule,
    fenceRule,
    image,
    link,
    strongStar,
    strongUnderscore,
    emStar,
    emUnderscore,
    strike,
    code,
    mathInline,
    autolink,
  ];
}

export function createInputRulesPlugin(ctx: WysiwygPluginContext): Plugin {
  return inputRules({ rules: buildRules(ctx, types(ctx.schema)) });
}

const HR_LINE = /^(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;

function splitTableRow(text: string): string[] {
  const inner = text.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
}

/**
 * Enter after a block shortcut typed on its own line: ```` ```lang ````, `$$`,
 * `---`/`***`/`___`, `| a | b |`. Revertible with Backspace like input rules.
 */
export function enterConversions(ctx: WysiwygPluginContext): Command {
  return (state, dispatch) => {
    const f = features(ctx);
    if (!f.inputRules) return false;
    const sel = state.selection;
    if (!(sel instanceof TextSelection) || !sel.$cursor) return false;
    const $cursor = sel.$cursor;
    const t = types(state.schema);
    const para = $cursor.parent;
    if (para.type !== t.paragraph || $cursor.parentOffset !== para.content.size) return false;
    const text = para.textBetween(0, para.content.size, "\n", "￼");
    const before = $cursor.before();
    let nodes: PMNode[] | null = null;
    let cursorOffset = 1;

    let m: RegExpExecArray | null;
    if (f.codeBlocks && (m = /^```([\w+#.-]*)\s*$/.exec(text))) {
      nodes = [t.code_block.create({ lang: m[1] ?? "" })];
    } else if (f.math && /^\$\$\s*$/.test(text)) {
      nodes = [t.math_block.create()];
    } else if (HR_LINE.test(text)) {
      nodes = [t.horizontal_rule.create(), t.paragraph.create()];
      cursorOffset = 2;
    } else if (f.gfmTables && /^\|.*\|\s*$/.test(text) && text.trim().length > 2) {
      const cells = splitTableRow(text);
      if (cells.length === 0) return false;
      const table = createTable(state.schema, 2, cells.length, cells);
      const header = table.firstChild!;
      nodes = [table];
      // First body cell: table open + header row + body row open + cell open.
      cursorOffset = 1 + header.nodeSize + 1 + 1;
    }
    if (!nodes) return false;
    const tr = state.tr;
    if (!replaceTextblock(tr, $cursor.pos, nodes)) return false;
    tr.setSelection(TextSelection.near(tr.doc.resolve(before + cursorOffset)));
    if (dispatch) dispatch(markRevertible(state, tr, $cursor.pos, $cursor.pos, "").scrollIntoView());
    return true;
  };
}
