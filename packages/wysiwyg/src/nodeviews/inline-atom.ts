import type { Node as PMNode } from "prosemirror-model";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";
import { historyCommand } from "../history.js";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { trackNodePopover } from "../ux/popover.js";
import { computedDir, h } from "./dom.js";

/**
 * Inline atom with a popover editor that opens when the node is selected
 * (click or arrow keys land on it as a NodeSelection). Field edits are
 * committed live with `setNodeAttribute`, which keeps the NodeSelection.
 */
export abstract class InlineAtomView implements NodeView {
  dom: HTMLElement;
  /** Chip body; `render()` writes here so the popover sibling survives re-renders. */
  protected content: HTMLElement;
  protected popover: HTMLElement | null = null;
  private untrack: (() => void) | null = null;

  constructor(
    protected node: PMNode,
    protected view: EditorView,
    protected getPos: () => number | undefined,
    protected pctx: WysiwygPluginContext,
    className: string,
    tag: "span" = "span",
  ) {
    this.content = h("span", { class: "rst-atom-content" });
    this.dom = h(tag, { class: className, contenteditable: "false" }, this.content);
    // Inline atoms render isolated so surrounding bidi text is not reordered across them.
    this.dom.setAttribute("dir", "ltr");
  }

  protected get t() {
    return this.pctx.engine.t;
  }

  /** Render the chip (called on create and every update). */
  abstract render(): void;
  /** Build the popover body; return the element to focus. */
  protected abstract buildEditor(popover: HTMLElement): HTMLElement | null;

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    const prev = this.node;
    this.node = node;
    if (!prev.sameMarkup(node)) {
      this.render();
      this.syncEditor();
    }
    return true;
  }

  /** Reflect external attr changes (undo) in open editor fields. */
  protected syncEditor(): void {}

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode");
    if (this.view.editable) this.open();
  }

  deselectNode() {
    this.dom.classList.remove("ProseMirror-selectednode");
    this.close();
  }

  protected open() {
    if (this.popover) return;
    const pop = h("span", { class: "rst-popover rst-inline-editor", role: "dialog", dir: this.pctx.getOptions().uiDir });
    const focusEl = this.buildEditor(pop);
    this.popover = pop;
    this.dom.append(pop);
    this.untrack = trackNodePopover(this.view, this.dom, pop);
    if (focusEl) setTimeout(() => focusEl.isConnected && focusEl.focus(), 0);
  }

  protected close() {
    this.untrack?.();
    this.untrack = null;
    this.popover?.remove();
    this.popover = null;
  }

  setAttr(name: string, value: unknown) {
    const pos = this.getPos();
    if (pos == null || this.node.attrs[name] === value) return;
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, name, value));
  }

  /** Leave the atom: put a cursor before/after it and return focus to the editor. */
  exit(side: -1 | 1) {
    const pos = this.getPos();
    if (pos == null) return;
    const target = side < 0 ? pos : pos + this.node.nodeSize;
    const { state } = this.view;
    this.close();
    this.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, target)).scrollIntoView());
    this.view.focus();
  }

  remove() {
    const pos = this.getPos();
    if (pos == null) return;
    this.close();
    const tr = this.view.state.tr.delete(pos, pos + this.node.nodeSize);
    this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos)));
    this.view.focus();
  }

  /** Shared key handling for single-field editors (input/textarea). */
  protected fieldKeys(field: HTMLInputElement | HTMLTextAreaElement, opts: { multiline?: boolean } = {}) {
    field.addEventListener("keydown", (ev: Event) => {
      // Duck-typed: webview/iframe hosts may deliver events from another realm.
      if (!("key" in ev)) return;
      const e = ev as KeyboardEvent;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        historyCommand(e.shiftKey ? "redo" : "undo", this.pctx)(this.view.state, this.view.dispatch);
        return;
      }
      if (e.key === "Escape" || (e.key === "Enter" && (!opts.multiline || !e.shiftKey) && !e.isComposing)) {
        e.preventDefault();
        this.exit(1);
        return;
      }
      if (e.key === "Backspace" && field.value === "") {
        e.preventDefault();
        this.remove();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const atStart = field.selectionStart === 0 && field.selectionEnd === 0;
        const atEnd = field.selectionStart === field.value.length && field.selectionEnd === field.value.length;
        const leftIsBack = computedDir(this.dom.parentElement) !== "rtl";
        // The field is LTR: its visual left edge is the start.
        if (e.key === "ArrowLeft" && atStart) {
          e.preventDefault();
          this.exit(leftIsBack ? -1 : 1);
        } else if (e.key === "ArrowRight" && atEnd) {
          e.preventDefault();
          this.exit(leftIsBack ? 1 : -1);
        }
      }
    });
  }

  stopEvent(event: Event): boolean {
    return !!this.popover && this.popover.contains(event.target as Node);
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy() {
    this.close();
  }

  /** Select this atom (opens the editor). */
  selectSelf() {
    const pos = this.getPos();
    if (pos == null) return;
    this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
  }
}
