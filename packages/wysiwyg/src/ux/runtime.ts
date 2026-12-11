import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { CommandArg, CommandId, SelectionInfo } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";

/** Command entry points handed to UI plugins (avoids import cycles with commands.ts). */
export interface UxRuntime {
  ctx: WysiwygPluginContext;
  run<C extends CommandId>(view: EditorView, id: C, args?: CommandArg<C>): boolean;
  can(state: EditorState, id: CommandId): boolean;
  selection(state: EditorState): Omit<SelectionInfo, "line">;
}

/** Re-run `fn` when focus enters or leaves the editor or any of the given elements. */
export function onFocusChange(view: EditorView, els: HTMLElement[], fn: () => void): () => void {
  const targets = [view.dom as HTMLElement, ...els];
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Deferred so `document.activeElement` already points at the new target.
  const handler = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(fn, 0);
  };
  for (const el of targets) {
    el.addEventListener("focusin", handler);
    el.addEventListener("focusout", handler);
  }
  return () => {
    if (timer) clearTimeout(timer);
    for (const el of targets) {
      el.removeEventListener("focusin", handler);
      el.removeEventListener("focusout", handler);
    }
  };
}

export function focusWithin(view: EditorView, el: HTMLElement): boolean {
  const active = el.ownerDocument.activeElement;
  return view.hasFocus() || (!!active && el.contains(active));
}
