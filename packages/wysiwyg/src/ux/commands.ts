import { NodeSelection, Selection, TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { Fragment, type Mark, type Node as PMNode, type NodeType } from "prosemirror-model";
import { lift, wrapIn } from "prosemirror-commands";
import { liftListItem, wrapInList } from "prosemirror-schema-list";
import { liftTarget } from "prosemirror-transform";
import { LRM, RLM, nextDirectionOverride } from "@raasta/core";
import type {
  BlockDirection,
  CommandArg,
  CommandArgs,
  CommandId,
  FeatureFlags,
  MdxComponentSpec,
  PropValue,
  SelectionInfo,
} from "@raasta/core";
import { historyCommand } from "../history.js";
import type { WysiwygPluginContext } from "./contract.js";
import { blockDirOverride, directionAt, leadingBlockDirMark, naturalBlockDirection } from "./bidi.js";
import { linkPopoverKey } from "./link-popover-state.js";
import { createTable } from "./table-model.js";
import { tableCommand, TABLE_COMMANDS } from "./tables.js";
import { insertZwnj, invisiblesEnabled, nearZwnj, toggleInvisibles } from "./zwnj.js";
import { componentsEnabled, findParent, isSafeUrl, markActive, types, type FoundNode, type NodeTypes } from "./util.js";

/** Commands that need a feature flag. */
const REQUIRES: Partial<Record<CommandId, (f: FeatureFlags) => boolean>> = {
  strike: (f) => f.strikethrough,
  taskList: (f) => f.taskLists,
  callout: (f) => f.callouts,
  codeBlock: (f) => f.codeBlocks,
  mermaid: (f) => f.mermaid && f.codeBlocks,
  mathBlock: (f) => f.math,
  inlineMath: (f) => f.math,
  table: (f) => f.gfmTables,
  image: (f) => f.images,
  component: (f) => f.customJsx,
  frontmatter: (f) => f.frontmatter,
  ...Object.fromEntries(TABLE_COMMANDS.map((id) => [id, (f: FeatureFlags) => f.gfmTables])),
};

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function inCodeBlock(state: EditorState): boolean {
  const { $from, $to } = state.selection;
  return !!$from.parent.type.spec.code || !!$to.parent.type.spec.code;
}

/** `setBlockType` that keeps each block's `dir` override. */
function setTextblockType(type: NodeType, attrs: Record<string, unknown> = {}): Command {
  return (state, dispatch) => {
    let applicable = false;
    for (const range of state.selection.ranges) {
      const from = range.$from.pos;
      const to = range.$to.pos;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (applicable) return false;
        if (!node.isTextblock || node.hasMarkup(type, { ...attrs, dir: node.attrs.dir })) return;
        if (node.type === type) {
          applicable = true;
        } else {
          const $pos = state.doc.resolve(pos);
          const index = $pos.index();
          applicable = $pos.parent.canReplaceWith(index, index + 1, type);
        }
        return;
      });
    }
    if (!applicable) return false;
    if (dispatch) {
      const tr = state.tr;
      for (const range of state.selection.ranges) {
        tr.setBlockType(range.$from.pos, range.$to.pos, type, (old) => ({ ...attrs, dir: old.attrs.dir }));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function unwrapNode(found: FoundNode): Command {
  return (state, dispatch) => {
    const $start = state.doc.resolve(found.pos + 1);
    const $end = state.doc.resolve(found.pos + found.node.nodeSize - 1);
    const range = $start.blockRange($end);
    const target = range && liftTarget(range);
    if (!range || target == null) return false;
    if (dispatch) dispatch(state.tr.lift(range, target).scrollIntoView());
    return true;
  };
}

/**
 * Insert a block near the selection: replaces an empty paragraph in place,
 * otherwise goes after the closest ancestor whose parent accepts it.
 */
function insertBlock(node: PMNode, select: "inside" | "after"): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const tr = state.tr;
    if (!state.selection.empty && state.selection instanceof TextSelection) tr.deleteSelection();
    const $pos = tr.selection.$from;
    let at: number | null = null;
    const tb = $pos.parent;
    if (tb.isTextblock && tb.type === t.paragraph && tb.content.size === 0 && $pos.depth > 0) {
      const container = $pos.node($pos.depth - 1);
      const index = $pos.index($pos.depth - 1);
      if (container.canReplaceWith(index, index + 1, node.type)) {
        at = $pos.before();
        tr.replaceWith(at, $pos.after(), node);
      }
    }
    if (at == null) {
      for (let d = $pos.depth; d >= 1 && at == null; d--) {
        const container = $pos.node(d - 1);
        const index = $pos.index(d - 1) + 1;
        if (container.canReplaceWith(index, index, node.type)) {
          at = $pos.after(d);
          tr.insert(at, node);
        }
      }
      if (at == null && $pos.depth === 0) {
        const index = $pos.index(0);
        if (!tr.doc.canReplaceWith(index, index, node.type)) return false;
        at = $pos.pos;
        tr.insert(at, node);
      }
    }
    if (at == null) return false;
    const end = at + node.nodeSize;
    const $end = tr.doc.resolve(end);
    if (!node.isTextblock && !$end.nodeAfter && $end.parent.canReplaceWith($end.index(), $end.index(), t.paragraph)) {
      tr.insert(end, t.paragraph.create());
    }
    if (select === "inside" && (node.isTextblock || node.content.size > 0 || node.type.spec.content)) {
      const inside = Selection.findFrom(tr.doc.resolve(at + 1), 1, true);
      tr.setSelection(inside ?? Selection.near(tr.doc.resolve(at)));
    } else {
      const after = Selection.findFrom(tr.doc.resolve(end), 1, true);
      tr.setSelection(after ?? Selection.near(tr.doc.resolve(end)));
    }
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
  };
}

export function linkRangeAt(state: EditorState, pos: number): { from: number; to: number; mark: Mark } | null {
  const t = types(state.schema);
  const $pos = state.doc.resolve(pos);
  const parent = $pos.parent;
  if (!parent.inlineContent) return null;
  const start = $pos.start();
  const before = $pos.parentOffset > 0 ? parent.childBefore($pos.parentOffset).node : null;
  const after = parent.childAfter($pos.parentOffset).node;
  const mark = (after && t.link.isInSet(after.marks)) || (before && t.link.isInSet(before.marks));
  if (!mark) return null;
  let runFrom = -1;
  let cursor = start;
  for (let i = 0; i < parent.childCount; i++) {
    const child = parent.child(i);
    const end = cursor + child.nodeSize;
    if (mark.isInSet(child.marks)) {
      if (runFrom < 0) runFrom = cursor;
      const nextHas = i + 1 < parent.childCount && mark.isInSet(parent.child(i + 1).marks);
      if (!nextHas && runFrom <= pos && end >= pos) return { from: runFrom, to: end, mark };
      if (!nextHas) runFrom = -1;
    }
    cursor = end;
  }
  return null;
}

type ListKind = "bullet" | "ordered" | "task";

function listKind(list: PMNode, t: NodeTypes): ListKind {
  if (list.type === t.ordered_list) return "ordered";
  return list.firstChild?.attrs.checked != null ? "task" : "bullet";
}

function toggleList(kind: ListKind): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const { $from, $to } = state.selection;
    const range = $from.blockRange($to, (n) => n.type === t.bullet_list || n.type === t.ordered_list);
    if (range) {
      const list = range.parent;
      if (listKind(list, t) === kind) return liftListItem(t.list_item)(state, dispatch);
      if (dispatch) {
        const listPos = range.$from.before(range.depth);
        const newType = kind === "ordered" ? t.ordered_list : t.bullet_list;
        const attrs = newType === list.type ? list.attrs : { dir: list.attrs.dir, tight: list.attrs.tight };
        const tr = state.tr.setNodeMarkup(listPos, newType, attrs);
        list.forEach((item, offset) => {
          const checked = kind === "task" ? (item.attrs.checked ?? false) : null;
          if (item.attrs.checked !== checked) tr.setNodeMarkup(listPos + 1 + offset, undefined, { ...item.attrs, checked });
        });
        dispatch(tr.scrollIntoView());
      }
      return true;
    }
    const listType = kind === "ordered" ? t.ordered_list : t.bullet_list;
    return wrapInList(listType)(
      state,
      dispatch &&
        ((tr: Transaction) => {
          if (kind === "task") {
            const list = findParent(tr.selection.$from, (n) => n.type === listType);
            list?.node.forEach((item, offset) => {
              tr.setNodeMarkup(list.pos + 1 + offset, undefined, { ...item.attrs, checked: false });
            });
          }
          dispatch(tr.scrollIntoView());
        }),
    );
  };
}

function textblocksInSelection(state: EditorState): Array<{ node: PMNode; pos: number }> {
  const blocks = new Map<number, PMNode>();
  for (const { $from, $to } of state.selection.ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!node.isTextblock) return true;
      if ("dir" in node.attrs) blocks.set(pos, node);
      return false;
    });
  }
  return Array.from(blocks, ([pos, node]) => ({ pos, node })).sort((a, b) => a.pos - b.pos);
}

function propDefaults(spec: MdxComponentSpec): Record<string, PropValue> {
  const out: Record<string, PropValue> = {};
  for (const [k, p] of Object.entries(spec.props ?? {})) if (p.default !== undefined) out[k] = p.default;
  return out;
}

/* ------------------------------------------------------------------ */
/* Command table                                                        */
/* ------------------------------------------------------------------ */

function toggleMarkCmd(get: (t: NodeTypes) => import("prosemirror-model").MarkType): Command {
  return (state, dispatch) => {
    if (inCodeBlock(state)) return false;
    const type = get(types(state.schema));
    const sel = state.selection;
    const $cursor = sel instanceof TextSelection ? sel.$cursor : null;
    const ranges = sel.ranges;
    if (sel.empty && !$cursor) return false;
    if ($cursor && !$cursor.parent.type.allowsMarkType(type)) return false;
    if (dispatch) {
      const tr = state.tr;
      if ($cursor) {
        if (type.isInSet(state.storedMarks || $cursor.marks())) tr.removeStoredMark(type);
        else tr.addStoredMark(type.create());
      } else {
        let has = false;
        for (const r of ranges) if (state.doc.rangeHasMark(r.$from.pos, r.$to.pos, type)) has = true;
        for (const r of ranges) {
          if (has) tr.removeMark(r.$from.pos, r.$to.pos, type);
          else {
            // Skip leading/trailing spaces so `** bold**` is never produced.
            let from = r.$from.pos;
            let to = r.$to.pos;
            const text = state.doc.textBetween(from, to, "\n", "￼");
            from += text.length - text.trimStart().length;
            to -= text.length - text.trimEnd().length;
            if (from < to) tr.addMark(from, to, type.create());
          }
        }
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function linkCommand(args: CommandArgs["link"] | undefined): Command {
  return (state, dispatch) => {
    if (inCodeBlock(state)) return false;
    const t = types(state.schema);
    const { from, to, empty, $from } = state.selection;
    if (!$from.parent.inlineContent) return false;
    if (!args) {
      if (dispatch) dispatch(state.tr.setMeta(linkPopoverKey, { open: true }).setMeta("addToHistory", false));
      return true;
    }
    const range = empty ? linkRangeAt(state, from) : { from, to };
    if (!args.href) {
      if (!range || !state.doc.rangeHasMark(range.from, range.to, t.link)) return false;
      if (dispatch) dispatch(state.tr.removeMark(range.from, range.to, t.link).scrollIntoView());
      return true;
    }
    if (!isSafeUrl(args.href)) return false;
    const mark = t.link.create({ href: args.href.trim(), title: args.title || null });
    if (dispatch) {
      const tr = state.tr;
      if (range && range.from < range.to) {
        tr.removeMark(range.from, range.to, t.link).addMark(range.from, range.to, mark);
      } else {
        const marks = $from.marks().filter((m) => m.type !== t.link);
        tr.insert(from, state.schema.text(args.href.trim(), [...marks, mark]));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function headingCommand(level: number): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const blocks = textblocksInSelection(state);
    const all = blocks.length > 0 && blocks.every((b) => b.node.type === t.heading && b.node.attrs.level === level);
    return all ? setTextblockType(t.paragraph)(state, dispatch) : setTextblockType(t.heading, { level })(state, dispatch);
  };
}

function blockquoteCommand(): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const bq = findParent(state.selection.$from, (n) => n.type === t.blockquote);
    if (bq) return unwrapNode(bq)(state, dispatch);
    return wrapIn(t.blockquote)(state, dispatch);
  };
}

function calloutCommand(args: CommandArgs["callout"] | undefined): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const { $from } = state.selection;
    const callout = findParent($from, (n) => n.type === t.callout);
    if (callout) {
      if (!args?.kind || args.kind === callout.node.attrs.kind) return unwrapNode(callout)(state, dispatch);
      if (dispatch) dispatch(state.tr.setNodeMarkup(callout.pos, undefined, { ...callout.node.attrs, kind: args.kind }));
      return true;
    }
    const kind = args?.kind ?? "note";
    const bq = findParent($from, (n) => n.type === t.blockquote);
    if (bq) {
      if (dispatch) dispatch(state.tr.setNodeMarkup(bq.pos, t.callout, { kind, title: null, fold: null, dir: bq.node.attrs.dir }));
      return true;
    }
    return wrapIn(t.callout, { kind })(state, dispatch);
  };
}

function codeBlockCommand(args: CommandArgs["codeBlock"] | undefined): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const sel = state.selection;
    const lang = args?.lang ?? "";
    const current =
      sel instanceof NodeSelection && sel.node.type === t.code_block
        ? { node: sel.node, pos: sel.from }
        : sel.$from.parent.type === t.code_block
          ? { node: sel.$from.parent, pos: sel.$from.before() }
          : null;
    if (current) {
      if (args?.lang != null && args.lang !== current.node.attrs.lang) {
        if (dispatch) dispatch(state.tr.setNodeMarkup(current.pos, undefined, { ...current.node.attrs, lang }));
        return true;
      }
      const tr = state.tr.setBlockType(current.pos, current.pos + current.node.nodeSize, t.paragraph);
      if (sel instanceof NodeSelection) tr.setSelection(TextSelection.create(tr.doc, current.pos + 1));
      if (dispatch) dispatch(tr.scrollIntoView());
      return true;
    }
    const { $from, $to } = sel;
    if (!$from.parent.isTextblock) return insertBlock(t.code_block.create({ lang }), "inside")(state, dispatch);
    if (!$from.sameParent($to)) {
      const range = $from.blockRange($to);
      if (range) {
        const children: PMNode[] = [];
        for (let i = range.startIndex; i < range.endIndex; i++) children.push(range.parent.child(i));
        if (
          children.every((c) => c.isTextblock) &&
          range.parent.canReplaceWith(range.startIndex, range.endIndex, t.code_block)
        ) {
          const text = children.map((c) => c.textContent).join("\n");
          const node = t.code_block.create({ lang }, text ? state.schema.text(text) : null);
          const tr = state.tr.replaceWith(range.start, range.end, node);
          tr.setSelection(TextSelection.create(tr.doc, range.start + 1 + text.length));
          if (dispatch) dispatch(tr.scrollIntoView());
          return true;
        }
      }
    }
    const idx = $from.index(-1);
    if ($from.depth > 0 && !$from.node(-1).canReplaceWith(idx, idx + 1, t.code_block)) {
      return insertBlock(t.code_block.create({ lang }), "inside")(state, dispatch);
    }
    if (dispatch) {
      const tr = state.tr.setBlockType($from.pos, $to.pos, t.code_block, { lang });
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function mathBlockCommand(): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const sel = state.selection;
    if (sel.$from.parent.type === t.math_block) return false;
    let tex = "";
    if (!sel.empty && sel instanceof TextSelection && sel.$from.sameParent(sel.$to) && sel.$from.parent.inlineContent) {
      tex = state.doc.textBetween(sel.from, sel.to, " ", " ");
    }
    return insertBlock(t.math_block.create(null, tex ? state.schema.text(tex) : null), "inside")(state, dispatch);
  };
}

function inlineMathCommand(): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    const sel = state.selection;
    if (sel instanceof NodeSelection && sel.node.type === t.math_inline) {
      const tex = sel.node.attrs.tex as string;
      if (dispatch) {
        const tr = tex ? state.tr.replaceSelectionWith(state.schema.text(tex), true) : state.tr.deleteSelection();
        dispatch(tr.scrollIntoView());
      }
      return true;
    }
    const { $from, $to } = sel;
    if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
    if (!$from.parent.canReplaceWith($from.index(), $from.indexAfter(), t.math_inline)) return false;
    if (!sel.empty && !$from.sameParent($to)) return false;
    if (dispatch) {
      const tex = sel.empty ? "" : state.doc.textBetween(sel.from, sel.to, " ", " ");
      const node = t.math_inline.create({ tex });
      const tr = state.tr.replaceSelectionWith(node, false);
      const pos = sel.from;
      // Empty math is selected so the node view opens its editor; converted text keeps typing flow.
      tr.setSelection(tex ? TextSelection.create(tr.doc, pos + node.nodeSize) : NodeSelection.create(tr.doc, pos));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function imageCommand(args: CommandArgs["image"] | undefined): Command {
  return (state, dispatch) => {
    if (!args?.src || !isSafeUrl(args.src, { image: true })) return false;
    const t = types(state.schema);
    const node = t.image.create({ src: args.src, alt: args.alt ?? "", title: args.title ?? null });
    const { $from } = state.selection;
    if ($from.parent.inlineContent && !$from.parent.type.spec.code && $from.parent.canReplaceWith($from.index(), $from.indexAfter(), t.image)) {
      if (dispatch) dispatch(state.tr.replaceSelectionWith(node, false).scrollIntoView());
      return true;
    }
    return insertBlock(t.paragraph.create(null, node), "after")(state, dispatch);
  };
}

function componentCommand(args: CommandArgs["component"] | undefined, ctx: WysiwygPluginContext): Command {
  return (state, dispatch) => {
    if (!args?.name) return false;
    const spec = ctx.engine.registry.get(args.name);
    if (!spec) return false;
    const t = types(state.schema);
    const props = { ...propDefaults(spec), ...(args.props ?? {}) };
    if (spec.kind === "text") {
      const node = t.component_inline.create({ name: spec.name, props, children: spec.hasChildren ? (spec.defaultChildren ?? "") : "" });
      const { $from } = state.selection;
      if ($from.parent.inlineContent && !$from.parent.type.spec.code && $from.parent.canReplaceWith($from.index(), $from.indexAfter(), node.type)) {
        if (dispatch) {
          const tr = state.tr.replaceSelectionWith(node, false);
          dispatch(tr.scrollIntoView());
        }
        return true;
      }
      return insertBlock(t.paragraph.create(null, node), "after")(state, dispatch);
    }
    let content = Fragment.empty;
    if (spec.hasChildren) {
      content = spec.defaultChildren ? ctx.parseMarkdown(spec.defaultChildren) : Fragment.from(t.paragraph.create());
    }
    let node: PMNode;
    try {
      node = t.component_block.createChecked({ name: spec.name, props }, content);
    } catch {
      node = t.component_block.create({ name: spec.name, props }, spec.hasChildren ? t.paragraph.create() : null);
    }
    return insertBlock(node, spec.hasChildren ? "inside" : "after")(state, dispatch);
  };
}

function frontmatterCommand(): Command {
  return (state, dispatch) => {
    const t = types(state.schema);
    if (dispatch) {
      const tr = state.tr;
      if (state.doc.firstChild?.type !== t.frontmatter) tr.insert(0, t.frontmatter.create());
      tr.setSelection(TextSelection.create(tr.doc, 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function toggleDirCommand(args: CommandArgs["toggleDir"] | undefined, ctx: WysiwygPluginContext): Command {
  return (state, dispatch) => {
    const blocks = textblocksInSelection(state);
    if (!blocks.length) return false;
    if (dispatch) {
      const first = blocks[0]!.node;
      const current = blockDirOverride(first) ?? "auto";
      const clean = first.cut(leadingBlockDirMark(first)?.len ?? 0);
      const natural = naturalBlockDirection(clean) ?? ctx.getOptions().dir;
      const next = args?.dir ?? nextDirectionOverride(current, natural);
      const tr = state.tr;
      for (const { pos, node } of blocks) {
        const blockPos = tr.mapping.map(pos);
        const start = blockPos + 1;
        if (node.attrs.dir !== "auto") tr.setNodeAttribute(blockPos, "dir", "auto");
        const len = leadingBlockDirMark(node)?.len ?? 0;
        if (len) tr.delete(start, start + len);
        if (next !== "auto") tr.insert(start, state.schema.text(next === "rtl" ? RLM : LRM));
      }
      dispatch(tr);
    }
    return true;
  };
}

function clearFormattingCommand(): Command {
  return (state, dispatch) => {
    if (inCodeBlock(state)) return false;
    const t = types(state.schema);
    const marks = [t.strong, t.em, t.strike, t.code];
    if (dispatch) {
      const tr = state.tr;
      if (state.selection.empty) tr.setStoredMarks([]);
      for (const r of state.selection.ranges) for (const m of marks) tr.removeMark(r.$from.pos, r.$to.pos, m);
      dispatch(tr);
    }
    return true;
  };
}

export function buildCommand(id: CommandId, args: unknown, ctx: WysiwygPluginContext): Command | null {
  const a = args as Record<string, unknown> | undefined;
  switch (id) {
    case "undo":
      return historyCommand("undo", ctx);
    case "redo":
      return historyCommand("redo", ctx);
    case "bold":
      return toggleMarkCmd((t) => t.strong);
    case "italic":
      return toggleMarkCmd((t) => t.em);
    case "strike":
      return toggleMarkCmd((t) => t.strike);
    case "code":
      return toggleMarkCmd((t) => t.code);
    case "link":
      return linkCommand(a as CommandArgs["link"]);
    case "paragraph":
      return (state, dispatch) => setTextblockType(types(state.schema).paragraph)(state, dispatch);
    case "heading":
      return headingCommand((a as CommandArgs["heading"])?.level ?? 1);
    case "bulletList":
      return toggleList("bullet");
    case "orderedList":
      return toggleList("ordered");
    case "taskList":
      return toggleList("task");
    case "blockquote":
      return blockquoteCommand();
    case "callout":
      return calloutCommand(a as CommandArgs["callout"]);
    case "codeBlock":
      return codeBlockCommand(a as CommandArgs["codeBlock"]);
    case "mermaid":
      return (state, dispatch) => {
        const diagram = types(state.schema).code_block.create({ lang: "mermaid" }, state.schema.text("graph TD\n  A[Start] --> B[End]"));
        return insertBlock(diagram, "inside")(state, dispatch);
      };
    case "mathBlock":
      return mathBlockCommand();
    case "inlineMath":
      return inlineMathCommand();
    case "table": {
      const ta = a as CommandArgs["table"];
      return (state, dispatch) =>
        !findParent(state.selection.$from, (n) => n.type.spec.tableRole === "table") &&
        insertBlock(createTable(state.schema, ta?.rows ?? 3, ta?.cols ?? 3), "inside")(state, dispatch);
    }
    case "hr":
      return (state, dispatch) => insertBlock(types(state.schema).horizontal_rule.create(), "after")(state, dispatch);
    case "image":
      return imageCommand(a as CommandArgs["image"]);
    case "component":
      return componentCommand(a as CommandArgs["component"], ctx);
    case "frontmatter":
      return frontmatterCommand();
    case "insertZwnj":
      return insertZwnj;
    case "toggleDir":
      return toggleDirCommand(a as CommandArgs["toggleDir"], ctx);
    case "toggleInvisibles":
      return toggleInvisibles;
    case "clearFormatting":
      return clearFormattingCommand();
    case "addRowBefore":
    case "addRowAfter":
    case "deleteRow":
    case "addColumnBefore":
    case "addColumnAfter":
    case "deleteColumn":
    case "deleteTable":
    case "alignColumn":
      return tableCommand(id, a as CommandArgs["alignColumn"]);
    default:
      return null;
  }
}

export function commandAllowed(id: CommandId, ctx: WysiwygPluginContext): boolean {
  const o = ctx.getOptions();
  if (o.readOnly && id !== "toggleInvisibles") return false;
  if (id === "component" && !componentsEnabled(ctx)) return false;
  const req = REQUIRES[id];
  return !req || req(o.features);
}

export function runCommand<C extends CommandId>(
  view: EditorView,
  id: C,
  args: CommandArg<C> | undefined,
  ctx: WysiwygPluginContext,
): boolean {
  if (!commandAllowed(id, ctx)) return false;
  const cmd = buildCommand(id, args, ctx);
  if (!cmd) return false;
  return cmd(view.state, view.dispatch, view);
}

export function canRunCommand(state: EditorState, id: CommandId, ctx: WysiwygPluginContext): boolean {
  if (!commandAllowed(id, ctx)) return false;
  if (id === "image") return !inCodeBlock(state);
  if (id === "component") return !inCodeBlock(state) && ctx.engine.registry.list().some((s) => !s.hidden);
  const defaults: Partial<Record<CommandId, unknown>> = {
    link: undefined,
    alignColumn: { align: null },
  };
  const cmd = buildCommand(id, defaults[id], ctx);
  return !!cmd && cmd(state);
}

/* ------------------------------------------------------------------ */
/* Selection state                                                      */
/* ------------------------------------------------------------------ */

export function getSelectionState(state: EditorState, ctx: WysiwygPluginContext): Omit<SelectionInfo, "line"> {
  const t = types(state.schema);
  const sel = state.selection;
  const { $from, from, to, empty } = sel;
  const active: SelectionInfo["active"] = {};
  const parent = $from.parent;

  active.bold = markActive(state, t.strong);
  active.italic = markActive(state, t.em);
  active.strike = markActive(state, t.strike);
  active.code = markActive(state, t.code);
  active.link = markActive(state, t.link) || (empty && !!linkRangeAt(state, from));
  active.paragraph = parent.type === t.paragraph;
  active.heading = parent.type === t.heading ? (parent.attrs.level as number) : false;

  const list = findParent($from, (n) => n.type === t.bullet_list || n.type === t.ordered_list);
  const kind = list ? listKind(list.node, t) : null;
  active.bulletList = kind === "bullet";
  active.orderedList = kind === "ordered";
  active.taskList = kind === "task";
  active.blockquote = !!findParent($from, (n) => n.type === t.blockquote);
  const callout = findParent($from, (n) => n.type === t.callout);
  active.callout = callout ? (callout.node.attrs.kind as string) : false;
  const selected = sel instanceof NodeSelection ? sel.node : null;
  active.codeBlock = parent.type === t.code_block || selected?.type === t.code_block;
  active.mathBlock = parent.type === t.math_block || selected?.type === t.math_block;
  active.inlineMath = selected?.type === t.math_inline;
  active.image = selected?.type === t.image;
  active.component = selected && (selected.type === t.component_block || selected.type === t.component_inline)
    ? (selected.attrs.name as string)
    : false;
  active.frontmatter = parent.type === t.frontmatter;
  active.table = !!findParent($from, (n) => n.type.spec.tableRole === "table");
  active.toggleInvisibles = invisiblesEnabled(state, ctx);

  const block = parent.isTextblock ? parent : textblocksInSelection(state)[0]?.node;
  const override: BlockDirection = (block && "dir" in block.attrs ? blockDirOverride(block) : null) ?? "auto";
  active.toggleDir = override === "auto" ? false : override;
  if (active.table) {
    const cell = findParent($from, (n) => n.type === t.table_cell || n.type === t.table_header);
    active.alignColumn = (cell?.node.attrs.align as string | null) ?? false;
  }

  const text = empty ? "" : state.doc.textBetween(from, to, "\n", "");
  return {
    dir: directionAt(state, from, ctx.getOptions().dir),
    dirOverride: override,
    empty,
    active,
    selectedChars: text ? [...text.replace(/\n/g, "")].length : 0,
    nearZwnj: nearZwnj(state),
  };
}
