import { PluginKey } from "prosemirror-state";

export interface LinkPopoverState {
  /** Explicitly opened for editing (Mod-k, toolbar, bubble menu). */
  editing: boolean;
  /** Range the edit applies to, mapped through changes. */
  from: number;
  to: number;
}

export type LinkPopoverMeta = { open: true } | { close: true };

export const linkPopoverKey = new PluginKey<LinkPopoverState>("rst-link-popover");
