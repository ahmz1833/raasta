import { DOMSerializer, type Node as PMNode } from "prosemirror-model";
import { orderedMarkerDigits } from "@raasta/renderer";
import type { EditorView, NodeView, ViewMutationRecord } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { h } from "./dom.js";
import { hasTaskItems } from "../schema.js";

/**
 * Browser extensions write `dir` and `style` on editor blocks. Redrawing the block for that makes
 * them write again, without end; the `data-rst-dir` styles keep the direction right instead.
 */
const ignoreMutation = (mutation: ViewMutationRecord) => mutation.type === "attributes";

export function blockView(node: PMNode, view: EditorView): NodeView {
  const { dom, contentDOM } = DOMSerializer.renderSpec(view.dom.ownerDocument, node.type.spec.toDOM!(node));
  return { dom, contentDOM, ignoreMutation };
}

// ProseMirror reuses the list DOM when editing across a numbering boundary such as 99 to 100.
export function orderedListView(node: PMNode, view: EditorView): NodeView {
  const { dom, contentDOM } = DOMSerializer.renderSpec(view.dom.ownerDocument, node.type.spec.toDOM!(node));
  const list = dom as HTMLOListElement;
  const resize = (count: number) => {
    const digits = orderedMarkerDigits(list.start, count);
    if (digits === list.dataset.rstDigits) return;
    if (digits) list.dataset.rstDigits = digits;
    else delete list.dataset.rstDigits;
  };
  resize(node.childCount);
  return {
    dom, contentDOM, ignoreMutation,
    update(next) {
      if (!node.sameMarkup(next)) return false;
      resize(next.childCount);
      return true;
    },
  };
}

export function bulletListView(node: PMNode, view: EditorView): NodeView {
  const { dom, contentDOM } = DOMSerializer.renderSpec(view.dom.ownerDocument, node.type.spec.toDOM!(node));
  return {
    dom, contentDOM, ignoreMutation,
    update(next) {
      if (!node.sameMarkup(next)) return false;
      const list = dom as HTMLElement;
      const task = hasTaskItems(next);
      if (task && !list.hasAttribute("data-task-list")) list.dataset.taskList = "true";
      if (!task && list.hasAttribute("data-task-list")) delete list.dataset.taskList;
      node = next;
      return true;
    },
  };
}

/** List item; task items (`checked` boolean) get a checkbox that toggles the attribute. */
export class ListItemView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private appliedDir: string | null = null;
  private checkbox: HTMLInputElement | null = null;
  private checkWrap: HTMLElement | null = null;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    pctx: WysiwygPluginContext,
  ) {
    const task = typeof node.attrs.checked === "boolean";
    this.dom = h("li");
    if (task) {
      this.checkbox = h("input", { type: "checkbox", "aria-label": pctx.engine.t("cmd.taskList"), tabindex: "-1" });
      this.checkbox.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.checkbox.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!this.view.editable) e.preventDefault();
        else this.toggle();
      });
      this.dom.className = "rst-task-item";
      this.checkWrap = h("span", { class: "rst-task-check", contenteditable: "false" }, this.checkbox);
      this.dom.append(this.checkWrap);
      this.contentDOM = h("div", { class: "rst-task-content" });
    } else {
      this.contentDOM = this.dom;
    }
    if (this.contentDOM !== this.dom) this.dom.append(this.contentDOM);
    this.sync();
  }

  private toggle() {
    const pos = this.getPos();
    if (pos == null || !this.view.editable) return;
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, "checked", !this.node.attrs.checked));
  }

  private sync() {
    const { checked, dir } = this.node.attrs;
    if (this.checkbox) {
      this.checkbox.checked = checked === true;
      this.checkbox.disabled = !this.view.editable;
      this.dom.dataset.checked = String(checked);
    }
    // Only undo our own explicit dir; an auto dir may come from the bidi plugin's decorations.
    if (dir && dir !== "auto") this.dom.setAttribute("dir", (this.appliedDir = dir));
    else if (this.appliedDir) {
      this.dom.removeAttribute("dir");
      this.appliedDir = null;
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    if ((typeof node.attrs.checked === "boolean") !== (typeof this.node.attrs.checked === "boolean")) return false;
    this.node = node;
    this.sync();
    return true;
  }

  stopEvent(event: Event): boolean {
    return event.target === this.checkbox || (event.target instanceof Node && !!this.checkWrap?.contains(event.target));
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target) || (mutation.type === "attributes" && mutation.target === this.dom);
  }
}
