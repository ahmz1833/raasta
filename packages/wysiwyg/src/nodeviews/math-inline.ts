import type { Node as PMNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { h } from "./dom.js";
import { InlineAtomView } from "./inline-atom.js";
import { renderTex } from "./katex.js";

/** `$…$`: KaTeX chip; selecting it opens a TeX field whose edits re-render the chip live. */
export class MathInlineView extends InlineAtomView {
  private input: HTMLInputElement | null = null;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, pctx: WysiwygPluginContext) {
    super(node, view, getPos, pctx, "rst-math-inline");
    this.dom.dataset.mathInline = "";
    this.render();
  }

  render() {
    const tex: string = this.node.attrs.tex;
    this.dom.dataset.tex = tex;
    this.dom.classList.toggle("rst-math-empty", !tex.trim());
    if (!tex.trim()) {
      this.content.textContent = "$ $";
      return;
    }
    renderTex(this.content, tex, false, this.t("math.error"));
  }

  protected buildEditor(popover: HTMLElement) {
    this.input = h("input", {
      class: "rst-math-inline-input",
      type: "text",
      dir: "ltr",
      spellcheck: "false",
      value: this.node.attrs.tex,
      placeholder: this.t("math.placeholder"),
      "aria-label": this.t("cmd.inlineMath"),
    });
    this.input.addEventListener("input", () => this.setAttr("tex", this.input!.value));
    this.fieldKeys(this.input);
    popover.append(this.input);
    return this.input;
  }

  protected override syncEditor() {
    if (this.input && this.input.value !== this.node.attrs.tex) this.input.value = this.node.attrs.tex;
  }

  protected override close() {
    super.close();
    this.input = null;
  }
}
