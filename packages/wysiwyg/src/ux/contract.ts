/**
 * LOCKED CONTRACT (Phase 0) between the two WYSIWYG tracks.
 *
 * Track C1 (engine core) owns: `engine.ts`, `bridge/**`, `nodeviews/**`,
 * `plugins/paste.ts`, `plugins/upload.ts`, `plugins/placeholder.ts`, `styles.ts`.
 * Track C2 (editing UX) owns: `ux/**` (input rules, keymaps, smart pairs,
 * tables UX, slash menu, bubble menu, link popover, bidi + ZWNJ plugins,
 * command execution).
 *
 * The engine builds `WysiwygPluginContext`, then calls `createUxPlugins(ctx)`
 * and routes `exec`/`can`/selection-state through the functions below.
 */
import type { Plugin, EditorState, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { Fragment, Slice } from "prosemirror-model";
import type { CommandArg, CommandId, EngineContext, ResolvedEditorOptions, SelectionInfo } from "@raasta/core";
import type { RaastaSchema } from "../schema.js";

export interface WysiwygPluginContext {
  schema: RaastaSchema;
  engine: EngineContext;
  /** Live options (changes after `updateOptions`). */
  getOptions(): ResolvedEditorOptions;
  /** Bridge: Markdown snippet → PM content (used by slash snippets, paste, insertMarkdown). */
  parseMarkdown(markdown: string, opts?: { inline?: boolean }): Fragment;
  /** Bridge: PM content → Markdown (used by copy-as-markdown). */
  serializeSlice(slice: Slice): string;
  /** Approximate 1-based source line for a document position. */
  lineAtPos(state: EditorState, pos: number): number;
}

/** Signatures Track C2 must export from `ux/index.ts`. */
export interface UxModule {
  createUxPlugins(ctx: WysiwygPluginContext): Plugin[];
  runCommand<C extends CommandId>(view: EditorView, id: C, args: CommandArg<C> | undefined, ctx: WysiwygPluginContext): boolean;
  canRunCommand(state: EditorState, id: CommandId, ctx: WysiwygPluginContext): boolean;
  /** Toolbar state + direction at the selection. `line` is filled in by the engine. */
  getSelectionState(state: EditorState, ctx: WysiwygPluginContext): Omit<SelectionInfo, "line">;
  /** Fired after options change so plugins can react without a rebuild. */
  reconfigureTransaction?(state: EditorState, ctx: WysiwygPluginContext): Transaction | null;
  uxCss: string;
}
