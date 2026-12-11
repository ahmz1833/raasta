import type { Node as PMNode } from "prosemirror-model";
import type { EditorView, NodeView, ViewMutationRecord } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { h } from "./dom.js";

/** List item; task items (`checked` boolean) get a checkbox that toggles the attribute. */
export class ListItemView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private appliedDir: string | null = null;
  private checkbox: HTMLInputElement | null = null;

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
      this.checkbox.addEventListener("mousedown", (e) => e.preventDefault());
      this.checkbox.addEventListener("click", (e) => {
        e.preventDefault();
        this.toggle();
      });
      this.dom.className = "rst-task-item";
      this.dom.append(h("span", { class: "rst-task-check", contenteditable: "false" }, this.checkbox));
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
    return event.target === this.checkbox;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target) || (mutation.type === "attributes" && mutation.target === this.dom);
  }
}
