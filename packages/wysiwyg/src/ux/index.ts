import type { Plugin, EditorState, Transaction } from "prosemirror-state";
import { keymap } from "prosemirror-keymap";
import { tableEditing } from "prosemirror-tables";
import type { CommandId } from "@raasta/core";
import type { UxModule, WysiwygPluginContext } from "./contract.js";
import { createBidiPlugin } from "./bidi.js";
import { createBlockHandlesPlugin } from "./block-handles.js";
import { createBubbleMenuPlugin } from "./bubble-menu.js";
import { canRunCommand, getSelectionState, runCommand } from "./commands.js";
import { createInputRulesPlugin } from "./inputrules.js";
import { buildKeymap, createTabEscapePlugin } from "./keymap.js";
import { createLinkPopoverPlugin } from "./link-popover.js";
import type { UxRuntime } from "./runtime.js";
import { createSlashMenuPlugin } from "./slash-menu.js";
import { createSmartPairsPlugin } from "./smart-pairs.js";
import { createTableControlsPlugin, tableKeymap } from "./tables.js";
import { uxRefreshKey } from "./util.js";
import { createInvisiblesPlugin } from "./zwnj.js";

export { runCommand, canRunCommand, getSelectionState } from "./commands.js";
export { uxCss } from "./styles.js";
export { directionAt, computeDirections, bidiKey } from "./bidi.js";
export { filterSlashItems, buildSlashItems, fuzzyScore, type SlashItem } from "./slash-items.js";
export { isSafeUrl } from "./util.js";

export function createRuntime(ctx: WysiwygPluginContext): UxRuntime {
  return {
    ctx,
    run: (view, id, args) => runCommand(view, id, args, ctx),
    can: (state: EditorState, id: CommandId) => canRunCommand(state, id, ctx),
    selection: (state: EditorState) => getSelectionState(state, ctx),
  };
}

/**
 * Plugin order matters: menus see keys first (Escape/Enter/arrows while open),
 * input rules run before smart pairs (so `](url)` + `)` converts before
 * type-over), table keys before list/general keys. The engine adds
 * `baseKeymap`, `history`, gap/drop cursors after these.
 */
export function createUxPlugins(ctx: WysiwygPluginContext): Plugin[] {
  const runtime = createRuntime(ctx);
  return [
    createTabEscapePlugin(),
    createSlashMenuPlugin(ctx, runtime),
    createLinkPopoverPlugin(ctx, runtime),
    createBubbleMenuPlugin(ctx, runtime),
    createInputRulesPlugin(ctx),
    createSmartPairsPlugin(ctx),
    keymap(tableKeymap(ctx)),
    keymap(buildKeymap(ctx, runtime)),
    tableEditing(),
    createTableControlsPlugin(ctx, runtime),
    createBidiPlugin(ctx),
    createInvisiblesPlugin(ctx),
    createBlockHandlesPlugin(ctx, runtime),
  ];
}

export function reconfigureTransaction(state: EditorState, _ctx: WysiwygPluginContext): Transaction | null {
  return state.tr.setMeta(uxRefreshKey, true).setMeta("addToHistory", false);
}

const _check: UxModule = {
  createUxPlugins,
  runCommand,
  canRunCommand,
  getSelectionState,
  reconfigureTransaction,
  uxCss: "",
};
void _check;
