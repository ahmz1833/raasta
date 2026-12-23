import { redo, undo } from "prosemirror-history";
import type { Command } from "prosemirror-state";
import type { WysiwygPluginContext } from "./ux/contract.js";

/** Undo or redo through the host's history when it owns one, otherwise through ProseMirror's. */
export function historyCommand(id: "undo" | "redo", ctx: WysiwygPluginContext): Command {
  return (state, dispatch, view) => {
    const host = ctx.getOptions().history;
    if (!host) return (id === "undo" ? undo : redo)(state, dispatch, view);
    if (dispatch) host[id]();
    else return (id === "undo" ? host.canUndo?.() : host.canRedo?.()) ?? true;
    return true;
  };
}
