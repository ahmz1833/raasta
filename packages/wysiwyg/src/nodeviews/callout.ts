import type { Node as PMNode } from "prosemirror-model";
import { Selection } from "prosemirror-state";
import type { EditorView, NodeView, ViewMutationRecord } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { button, h } from "./dom.js";

export const CALLOUT_KINDS = ["note", "tip", "info", "warning", "danger"];

/** `> [!kind]± title`: kind selector, editable title, fold marker and an editable body. */
export class CalloutView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private appliedDir: string | null = null;
  private kindSelect: HTMLSelectElement;
  private titleInput: HTMLInputElement;
  private foldButton: HTMLButtonElement;
  private header: HTMLElement;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private pctx: WysiwygPluginContext,
  ) {
    const t = pctx.engine.t;
    const readOnly = !view.editable;
    this.kindSelect = h("select", { class: "rst-callout-kind", "aria-label": t("cmd.callout"), disabled: readOnly });
    this.fillKinds();
    this.kindSelect.addEventListener("change", () => this.setAttr("kind", this.kindSelect.value));

    this.titleInput = h("input", {
      class: "rst-callout-title",
      type: "text",
      dir: "auto",
      placeholder: t("callout.title"),
      "aria-label": t("callout.title"),
      readonly: readOnly,
    });
    this.titleInput.value = node.attrs.title ?? "";
    this.titleInput.addEventListener("input", () => this.setAttr("title", this.titleInput.value || null));
    this.titleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "Escape") {
        e.preventDefault();
        this.focusBody();
      }
    });

    this.foldButton = button(t("callout.fold"), { class: "rst-callout-fold", disabled: readOnly });
    this.foldButton.addEventListener("click", () => {
      const next = this.node.attrs.fold === null ? "+" : this.node.attrs.fold === "+" ? "-" : null;
      this.setAttr("fold", next);
    });

    this.header = h(
      "div",
      { class: "rst-callout-header", contenteditable: "false" },
      h("span", { class: "rst-callout-icon", "aria-hidden": "true" }),
      this.kindSelect,
      this.titleInput,
      this.foldButton,
    );
    this.contentDOM = h("div", { class: "rst-callout-body" });
    this.dom = h("div", { class: "rst-callout" }, this.header, this.contentDOM);
    this.sync();
  }

  private fillKinds() {
    const t = this.pctx.engine.t;
    const kind: string = this.node.attrs.kind;
    const kinds = CALLOUT_KINDS.includes(kind) ? CALLOUT_KINDS : [...CALLOUT_KINDS, kind];
    this.kindSelect.replaceChildren(
      ...kinds.map((k) => {
        const key = `callout.${k}`;
        const label = t(key);
        return h("option", { value: k }, label === key ? k : label);
      }),
    );
    this.kindSelect.value = kind;
  }

  private sync() {
    const a = this.node.attrs;
    this.dom.dataset.callout = a.kind;
    // Only undo our own explicit dir; an auto dir may come from the bidi plugin's decorations.
    if (a.dir && a.dir !== "auto") this.dom.setAttribute("dir", (this.appliedDir = a.dir));
    else if (this.appliedDir) {
      this.dom.removeAttribute("dir");
      this.appliedDir = null;
    }
    if (a.fold) this.dom.dataset.fold = a.fold;
    else delete this.dom.dataset.fold;
    this.foldButton.textContent = a.fold === "-" ? "▸" : a.fold === "+" ? "▾" : "·";
    this.foldButton.setAttribute("aria-pressed", String(a.fold !== null));
    if (this.kindSelect.value !== a.kind) this.fillKinds();
    if (document.activeElement !== this.titleInput && this.titleInput.value !== (a.title ?? "")) this.titleInput.value = a.title ?? "";
  }

  private setAttr(name: string, value: unknown) {
    const pos = this.getPos();
    if (pos == null || this.node.attrs[name] === value || !this.view.editable) return;
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, name, value));
  }

  private focusBody() {
    const pos = this.getPos();
    if (pos == null) return;
    this.view.focus();
    const { state } = this.view;
    this.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(pos + 1), 1)).scrollIntoView());
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.sync();
    return true;
  }

  stopEvent(event: Event): boolean {
    return this.header.contains(event.target as Node);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target);
  }
}
