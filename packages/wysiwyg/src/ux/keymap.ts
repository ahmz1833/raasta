import { Plugin, Selection, TextSelection, type Command } from "prosemirror-state";
import { chainCommands, exitCode, lift } from "prosemirror-commands";
import { undoInputRule } from "prosemirror-inputrules";
import { liftListItem, sinkListItem, splitListItem } from "prosemirror-schema-list";
import { COMMAND_KEYS, HEADING_KEY_PREFIX, MODE_KEYS, type CommandId } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { enterConversions } from "./inputrules.js";
import type { UxRuntime } from "./runtime.js";
import { deleteEmptyPair } from "./smart-pairs.js";
import { features, types } from "./util.js";

const insertHardBreak: Command = (state, dispatch) => {
  const t = types(state.schema);
  const { $from } = state.selection;
  if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
  if (!$from.parent.canReplaceWith($from.index(), $from.indexAfter(), t.hard_break)) return false;
  if (dispatch) dispatch(state.tr.replaceSelectionWith(t.hard_break.create()).scrollIntoView());
  return true;
};

/** Typora: Backspace at the very start of a heading / list item / quote unwraps one level. */
const backspaceAtStart: Command = (state, dispatch) => {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.$cursor || sel.$cursor.parentOffset > 0) return false;
  const $c = sel.$cursor;
  const t = types(state.schema);
  if ($c.parent.type === t.heading) {
    if (dispatch) dispatch(state.tr.setBlockType($c.pos, $c.pos, t.paragraph, (n) => ({ dir: n.attrs.dir })));
    return true;
  }
  if ($c.depth < 2 || $c.index(-1) !== 0) return false;
  const container = $c.node(-1);
  if (container.type === t.list_item) {
    if (container.attrs.checked != null) {
      if (dispatch) dispatch(state.tr.setNodeMarkup($c.before(-1), undefined, { ...container.attrs, checked: null }));
      return true;
    }
    return liftListItem(t.list_item)(state, dispatch);
  }
  if (container.type === t.blockquote || container.type === t.callout) return lift(state, dispatch);
  return false;
};

/** Enter in a list: new item (unchecked for task lists); Enter on an empty item leaves the list. */
const listEnter: Command = (state, dispatch) => {
  const t = types(state.schema);
  const { $from } = state.selection;
  if ($from.depth < 2) return false;
  const item = $from.node(-1);
  if (item.type !== t.list_item || $from.parent.type.spec.code) return false;
  if ($from.parent.content.size === 0 && item.childCount === 1) return liftListItem(t.list_item)(state, dispatch);
  return splitListItem(t.list_item, item.attrs.checked != null ? { checked: false } : undefined)(state, dispatch);
};

function inList(state: import("prosemirror-state").EditorState): boolean {
  const t = types(state.schema);
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === t.list_item) return true;
  return false;
}

/** Escape, then Tab within two seconds, moves focus out of the text, as it does in source mode. */
export function createTabEscapePlugin(): Plugin {
  let until = 0;
  return new Plugin({
    props: {
      handleDOMEvents: {
        keydown: (_view, event) => {
          if (event.key === "Escape") until = Date.now() + 2000;
          else if (event.key === "Tab") return Date.now() < until;
          else if (event.key !== "Shift") until = 0;
          return false;
        },
      },
    },
  });
}

export function buildKeymap(ctx: WysiwygPluginContext, runtime: UxRuntime): Record<string, Command> {
  const keys: Record<string, Command> = {};
  const bind = (key: string, cmd: Command) => {
    const prev = keys[key];
    keys[key] = prev ? chainCommands(prev, cmd) : cmd;
  };
  const exec =
    (id: CommandId, args?: unknown): Command =>
    (_state, _dispatch, view) =>
      !!view && runtime.run(view, id, args as never);

  for (const [id, combos] of Object.entries(COMMAND_KEYS) as Array<[CommandId, string[]]>) {
    for (const combo of combos) {
      if (id === "insertZwnj") {
        // Always swallow the key when shortcuts are on: Shift-Space must never scroll the page.
        bind(combo, (state, dispatch, view) => {
          if (!features(ctx).zwnjShortcuts || !view) return false;
          runtime.run(view, "insertZwnj");
          return true;
        });
      } else {
        bind(combo, exec(id));
      }
    }
  }
  for (let level = 1; level <= 6; level++) bind(`${HEADING_KEY_PREFIX}${level}`, exec("heading", { level }));

  for (const [combo, target] of Object.entries(MODE_KEYS)) {
    bind(combo, () => {
      const modes = ctx.getOptions().features.modes;
      const mode = target === "toggle-source" ? "source" : target;
      if (!modes.includes(mode)) return false;
      ctx.engine.requestMode(mode);
      return true;
    });
  }

  bind("Enter", enterConversions(ctx));
  bind("Enter", listEnter);
  bind("Shift-Enter", chainCommands(exitCode, insertHardBreak));
  bind("Mod-Enter", exitCode);

  bind("Tab", (state, dispatch) => {
    if (!inList(state)) return features(ctx).tabIndents;
    sinkListItem(types(state.schema).list_item)(state, dispatch);
    return true;
  });
  bind("Shift-Tab", (state, dispatch) => {
    if (!inList(state)) return features(ctx).tabIndents;
    liftListItem(types(state.schema).list_item)(state, dispatch);
    return true;
  });

  // Move synchronously through PM state so DOMObserver's post-focus guard never snaps Home/Ctrl+Home back.
  bind("Mod-Home", (state, dispatch) => {
    if (dispatch) dispatch(state.tr.setSelection(Selection.atStart(state.doc)).scrollIntoView());
    return true;
  });
  bind("Mod-End", (state, dispatch) => {
    if (dispatch) dispatch(state.tr.setSelection(Selection.atEnd(state.doc)).scrollIntoView());
    return true;
  });
  bind("Home", (state, dispatch, view) => {
    const sel = state.selection;
    if (!(sel instanceof TextSelection) || !sel.$cursor || sel.$cursor.parentOffset === 0) return false;
    const start = sel.$cursor.start();
    if (Selection.atStart(state.doc).from !== start) return false;
    if (view && typeof Range !== "undefined" && typeof Range.prototype.getClientRects === "function") {
      if (!view.endOfTextblock("up")) return false;
    }
    if (dispatch) dispatch(state.tr.setSelection(TextSelection.create(state.doc, start)).scrollIntoView());
    return true;
  });

  bind("Backspace", (state, dispatch, view) => features(ctx).inputRules && undoInputRule(state, dispatch, view));
  bind("Backspace", deleteEmptyPair(ctx));
  bind("Backspace", backspaceAtStart);
  return keys;
}
