import {
  MODE_KEYS,
  type CommandArg,
  type CommandId,
  type EditorEngine,
  type EngineContext,
  type EngineFactory,
  type ResolvedEditorOptions,
  type SelectionInfo,
} from "@raasta/core";
import { openLinkSafely } from "@raasta/core";
import { baseKeymap } from "prosemirror-commands";
import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { closeHistory, history } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as PMNode } from "prosemirror-model";
import { EditorState, NodeSelection, Plugin, Selection, type Command, type Transaction } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";
import { EditorView } from "prosemirror-view";
import {
  blockIndexAtLine,
  blockStartLines,
  docToMarkdown,
  lineAtPos,
  parseDocument,
  parseMarkdownFragment,
  serializeSlice,
  type BridgeOptions,
  type BridgeSourceMap,
} from "./bridge/index.js";
import { historyCommand } from "./history.js";
import { componentFocusPlugin, createNodeViews, islandArrowPlugin, openEditorFor } from "./nodeviews/index.js";
import { WysiwygFind } from "./plugins/find.js";
import { markdownSlice, pastePlugin } from "./plugins/paste.js";
import { placeholderPlugin } from "./plugins/placeholder.js";
import { uploadPlugin } from "./plugins/upload.js";
import { schema } from "./schema.js";
import type { WysiwygPluginContext } from "./ux/contract.js";
import * as ux from "./ux/index.js";

/** Transactions that must not be reported as user edits (external `setValue`). */
const SILENT = "rst-silent";

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (/(auto|scroll|overlay)/.test(style.overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

/**
 * Turns `tr.doc` into `next` and returns where the change ends, or null when they are equal.
 * Replacing whole blocks would push a caret out of the paragraph being edited, so the
 * replacement is narrowed to the differing content whenever that reproduces `next` exactly.
 */
function replaceDifference(tr: Transaction, next: PMNode): number | null {
  const cur = tr.doc;
  const from = cur.content.findDiffStart(next.content);
  const ends = cur.content.findDiffEnd(next.content);
  if (from === null || !ends) return null;
  // Repeated content ("aa" → "aaa") makes the common prefix and suffix overlap.
  const overlap = Math.max(0, from - Math.min(ends.a, ends.b));
  const to = ends.a + overlap;
  const end = ends.b + overlap;
  try {
    const step = new ReplaceStep(from, to, next.slice(from, end));
    if (step.apply(cur).doc?.eq(next)) {
      tr.step(step);
      return end;
    }
  } catch {
    /* The two sides cut at different depths; replace the blocks instead. */
  }

  let start = 0;
  const max = Math.min(cur.childCount, next.childCount);
  while (start < max && cur.child(start).eq(next.child(start))) start++;
  let endCur = cur.childCount;
  let endNext = next.childCount;
  while (endCur > start && endNext > start && cur.child(endCur - 1).eq(next.child(endNext - 1))) {
    endCur--;
    endNext--;
  }
  let blockFrom = 0;
  for (let i = 0; i < start; i++) blockFrom += cur.child(i).nodeSize;
  let blockTo = blockFrom;
  for (let i = start; i < endCur; i++) blockTo += cur.child(i).nodeSize;
  const nodes: PMNode[] = [];
  for (let i = start; i < endNext; i++) nodes.push(next.child(i));
  tr.replaceWith(blockFrom, blockTo, nodes);
  return blockFrom + nodes.reduce((size, node) => size + node.nodeSize, 0);
}

class WysiwygEngine implements EditorEngine {
  readonly kind = "wysiwyg" as const;
  readonly dom: HTMLElement;
  readonly view: EditorView;
  readonly find = new WysiwygFind(() => this.view);
  private options: ResolvedEditorOptions;
  private sourceMap: BridgeSourceMap;
  private cache: { doc: PMNode; value: string } | null = null;
  private readonly pctx: WysiwygPluginContext;
  private readonly plugins: Plugin[];
  private destroyed = false;

  constructor(
    parent: HTMLElement,
    value: string,
    private readonly ctx: EngineContext,
  ) {
    this.options = ctx.options;
    this.pctx = {
      schema,
      engine: ctx,
      getOptions: () => this.options,
      parseMarkdown: (markdown, opts) => parseMarkdownFragment(markdown, this.bridge(), opts),
      serializeSlice: (slice) => serializeSlice(slice, this.bridge()),
      lineAtPos: (state, pos) => lineAtPos(state.doc, pos, this.sourceMap, this.ctx.pipeline),
    };

    const parsed = parseDocument(value, this.bridge());
    this.sourceMap = parsed.sourceMap;
    this.plugins = this.buildPlugins();

    this.dom = document.createElement("div");
    this.dom.className = "rst-wysiwyg";
    parent.append(this.dom);

    this.view = new EditorView(this.dom, {
      state: EditorState.create({ doc: parsed.doc, plugins: this.plugins }),
      dispatchTransaction: (tr) => this.dispatch(tr),
      editable: () => !this.options.readOnly,
      attributes: () => this.attributes(),
      nodeViews: createNodeViews(this.pctx),
    });
    this.cache = { doc: parsed.doc, value };
    this.syncRoot();

    this.dom.addEventListener("focusin", (e) => {
      if (!this.dom.contains(e.relatedTarget as Node | null)) ctx.onFocus();
    });
    this.dom.addEventListener("focusout", (e) => {
      if (!this.dom.contains(e.relatedTarget as Node | null)) ctx.onBlur();
    });
  }

  private bridge(): BridgeOptions {
    return { pipeline: this.ctx.pipeline, registry: this.ctx.registry };
  }

  private attributes(): Record<string, string> {
    const o = this.options;
    return {
      class: "rst-wysiwyg-content",
      dir: o.dir,
      "data-rst-dir": o.dir,
      lang: o.contentLanguage,
      spellcheck: String(o.features.spellcheck),
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": this.ctx.t("editor.label"),
      "aria-readonly": String(o.readOnly),
    };
  }

  private syncRoot() {
    this.dom.dataset.readonly = String(this.options.readOnly);
    this.dom.toggleAttribute("data-rst-justify", this.options.features.justifyParagraphs);
    this.dom.dataset.invisibles = String(this.options.features.showInvisibles);
  }

  private engineKeymap(): Plugin {
    const bindings: Record<string, Command> = {
      "Mod-z": historyCommand("undo", this.pctx),
      "Mod-Shift-z": historyCommand("redo", this.pctx),
      "Mod-y": historyCommand("redo", this.pctx),
      // A selected block component opens its props editor on Enter.
      Enter: (state, _dispatch, view) => {
        const sel = state.selection;
        if (!(sel instanceof NodeSelection) || sel.node.type.name !== "component_block" || !view) return false;
        return openEditorFor(view.nodeDOM(sel.from));
      },
    };
    for (const [key, target] of Object.entries(MODE_KEYS)) {
      bindings[key] = () => {
        this.ctx.requestMode(target === "toggle-source" ? "source" : target);
        return true;
      };
    }
    return keymap(bindings);
  }

  /** Mod-click (or any click while read-only) follows a link through the host's `openLink` hook. */
  private linkClickPlugin(): Plugin {
    return new Plugin({
      props: {
        handleClick: (view, pos, event) => {
          if (event.button !== 0 || !(event.metaKey || event.ctrlKey || this.options.readOnly)) return false;
          const $pos = view.state.doc.resolve(pos);
          const link = $pos.marks().find((m) => m.type.name === "link") ?? $pos.nodeAfter?.marks.find((m) => m.type.name === "link");
          if (!link) return false;
          event.preventDefault();
          return openLinkSafely(String(link.attrs.href ?? ""), this.ctx.openLink, view.dom.ownerDocument.defaultView);
        },
      },
    });
  }

  private buildPlugins(): Plugin[] {
    const extra = (this.options.extensions.wysiwyg ?? []).filter((p): p is Plugin => p instanceof Plugin);
    return [
      islandArrowPlugin(),
      componentFocusPlugin(),
      uploadPlugin(this.pctx),
      pastePlugin(this.pctx),
      ...ux.createUxPlugins(this.pctx),
      placeholderPlugin(this.pctx),
      this.linkClickPlugin(),
      this.find.plugin(),
      // After UX plugins so their bindings (if any) win without double handling.
      this.engineKeymap(),
      keymap(baseKeymap),
      ...(this.options.history ? [] : [history()]),
      dropCursor({ class: "rst-dropcursor" }),
      gapCursor(),
      ...extra,
    ];
  }

  private dispatch(tr: Transaction) {
    if (this.destroyed) return;
    const state = this.view.state.apply(tr);
    this.view.updateState(state);
    if (tr.docChanged && !tr.getMeta(SILENT)) this.ctx.onChange();
    if (tr.docChanged || tr.selectionSet) this.ctx.onSelectionChange(this.getSelectionInfo());
  }

  getValue(): string {
    const doc = this.view.state.doc;
    if (this.cache?.doc === doc) return this.cache.value;
    const value = docToMarkdown(doc, this.bridge(), this.sourceMap);
    this.cache = { doc, value };
    return value;
  }

  setValue(value: string, opts: { addToHistory?: boolean; revealChange?: boolean } = {}): void {
    if (opts.addToHistory === false) {
      const parsed = parseDocument(value, this.bridge());
      this.sourceMap = parsed.sourceMap;
      this.view.updateState(EditorState.create({ doc: parsed.doc, plugins: this.plugins }));
      this.cache = { doc: parsed.doc, value };
      this.ctx.onSelectionChange(this.getSelectionInfo());
      return;
    }
    this.applyExternal(value, opts.revealChange);
  }

  /**
   * Minimal external update (e.g. a host file changed on disk): only the content
   * that differs is replaced, so the selection, node views and history survive,
   * and untouched nodes are re-pointed at their new source ranges.
   */
  private applyExternal(value: string, revealChange = false) {
    if (value === this.getValue()) return;
    const parsed = parseDocument(value, this.bridge());
    const cur = this.view.state.doc;
    const next = parsed.doc;
    // A keystroke immediately after a host update must not undo the entire loaded document.
    const tr = closeHistory(this.view.state.tr).setMeta(SILENT, true);
    const changeEnd = replaceDifference(tr, next);
    if (revealChange && changeEnd !== null) {
      tr.setSelection(Selection.near(tr.doc.resolve(Math.min(changeEnd, tr.doc.content.size)), -1)).scrollIntoView();
    }
    // Rebuild the map before dispatch so listeners pulling getValue() see the new source.
    const map = parsed.sourceMap;
    const doc = tr.doc;
    if (doc.childCount === next.childCount) {
      doc.forEach((child, _o, i) => {
        const fresh = next.child(i);
        const range = map.ranges.get(fresh);
        if (child !== fresh && range) map.ranges.set(child, range);
        if (map.originals[i] === fresh) map.originals[i] = child;
      });
    }
    this.sourceMap = map;
    this.cache = { doc, value };
    this.view.dispatch(tr);
    if (tr.docChanged) this.view.dispatch(closeHistory(this.view.state.tr));
  }

  focus(): void {
    this.view.focus();
  }

  hasFocus(): boolean {
    return this.view.hasFocus() || this.dom.contains(this.dom.ownerDocument.activeElement);
  }

  exec<C extends CommandId>(command: C, args?: CommandArg<C>): boolean {
    if (this.options.readOnly) return false;
    try {
      return ux.runCommand(this.view, command, args, this.pctx);
    } catch (e) {
      console.error(`[raasta] command "${command}" failed`, e);
      return false;
    }
  }

  can(command: CommandId): boolean {
    if (this.options.readOnly) return false;
    try {
      return ux.canRunCommand(this.view.state, command, this.pctx);
    } catch {
      return false;
    }
  }

  getSelectionInfo(): SelectionInfo {
    const state = this.view.state;
    const line = lineAtPos(state.doc, state.selection.head, this.sourceMap, this.ctx.pipeline);
    try {
      return { ...ux.getSelectionState(state, this.pctx), line };
    } catch {
      const { from, to, empty } = state.selection;
      return {
        line,
        dir: this.options.dir,
        dirOverride: "auto",
        empty,
        active: {},
        selectedChars: empty ? 0 : state.doc.textBetween(from, to, "\n").length,
        nearZwnj: false,
      };
    }
  }

  private blockPositions(): number[] {
    const out: number[] = [];
    this.view.state.doc.forEach((_n, offset) => out.push(offset));
    return out;
  }

  getTopLine(): number {
    const doc = this.view.state.doc;
    try {
      const scroller = scrollParent(this.view.dom);
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const positions = this.blockPositions();
      let lo = 0;
      let hi = positions.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        const el = this.view.nodeDOM(positions[mid]!) as HTMLElement | null;
        const bottom = el?.getBoundingClientRect?.().bottom ?? 0;
        if (bottom >= top) hi = mid;
        else lo = mid + 1;
      }
      return blockStartLines(doc, this.sourceMap, this.ctx.pipeline)[lo] ?? 1;
    } catch {
      return 1;
    }
  }

  scrollToLine(line: number): void {
    const doc = this.view.state.doc;
    const index = blockIndexAtLine(doc, line, this.sourceMap, this.ctx.pipeline);
    const el = this.view.nodeDOM(this.blockPositions()[index] ?? 0) as HTMLElement | null;
    if (!el?.getBoundingClientRect) return;
    const scroller = scrollParent(this.view.dom);
    const delta = el.getBoundingClientRect().top - (scroller ? scroller.getBoundingClientRect().top : 0);
    const { height, maxHeight } = this.options.layout;
    if (scroller) scroller.scrollTop += delta;
    // A sized editor whose content fits has nothing to scroll; the host page is not its to move.
    else if (height !== "auto" || maxHeight !== "none") return;
    else this.dom.ownerDocument.defaultView?.scrollBy?.(0, delta);
  }

  setCursorLine(line: number, opts: { scroll?: boolean } = {}): void {
    const doc = this.view.state.doc;
    const index = blockIndexAtLine(doc, line, this.sourceMap, this.ctx.pipeline);
    const pos = this.blockPositions()[index] ?? 0;
    const selection = Selection.near(doc.resolve(Math.min(pos + 1, doc.content.size)), 1);
    const tr = this.view.state.tr.setSelection(selection);
    this.view.dispatch(opts.scroll === false ? tr : tr.scrollIntoView());
  }

  insertText(text: string): void {
    if (this.options.readOnly) return;
    this.view.dispatch(this.view.state.tr.insertText(text).scrollIntoView());
  }

  insertMarkdown(markdown: string): void {
    if (this.options.readOnly) return;
    const slice = markdownSlice(markdown, this.pctx);
    this.view.dispatch(this.view.state.tr.replaceSelection(slice).scrollIntoView());
  }

  updateOptions(options: ResolvedEditorOptions): void {
    this.options = options;
    this.syncRoot();
    // A fresh nodeViews object makes PM rebuild node views (locale, readOnly, dir).
    this.view.setProps({ nodeViews: createNodeViews(this.pctx) });
    const tr = ux.reconfigureTransaction?.(this.view.state, this.pctx) ?? this.view.state.tr;
    this.view.dispatch(tr.setMeta("rst-options", true));
  }

  destroy(): void {
    if (this.destroyed) return;
    this.view.destroy();
    this.destroyed = true;
    this.dom.remove();
  }
}

export const createWysiwygEngine: EngineFactory = (parent, value, ctx) => new WysiwygEngine(parent, value, ctx);
