import type { Node as PMNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { h } from "./dom.js";
import { InlineAtomView } from "./inline-atom.js";

const LABEL_KEY: Record<string, string> = {
  html: "island.rawHtml",
  jsx: "island.jsx",
  esm: "island.esm",
  expression: "island.expression",
  markdown: "island.markdown",
};

/** Inline raw HTML / JSX / expression / unmodeled Markdown, shown verbatim and edited in a popover. */
export class RawInlineView extends InlineAtomView {
  private field: HTMLTextAreaElement | null = null;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, pctx: WysiwygPluginContext) {
    super(node, view, getPos, pctx, "rst-raw-inline");
    this.render();
  }

  render() {
    const format: string = this.node.attrs.format;
    this.dom.dataset.rawInline = format;
    this.dom.title = this.t(LABEL_KEY[format] ?? "island.markdown");
    this.content.replaceChildren(h("code", { dir: "ltr" }, this.node.attrs.value || " "));
  }

  protected buildEditor(popover: HTMLElement) {
    const value: string = this.node.attrs.value;
    this.field = h("textarea", {
      class: "rst-raw-inline-input",
      dir: "ltr",
      spellcheck: "false",
      rows: Math.min(6, value.split("\n").length),
      "aria-label": this.t(LABEL_KEY[this.node.attrs.format] ?? "island.markdown"),
    });
    this.field.value = value;
    this.field.addEventListener("input", () => this.setAttr("value", this.field!.value));
    this.fieldKeys(this.field, { multiline: true });
    popover.append(h("span", { class: "rst-popover-label" }, this.dom.title), this.field);
    return this.field;
  }

  protected override syncEditor() {
    if (this.field && this.field.value !== this.node.attrs.value) this.field.value = this.node.attrs.value;
  }

  protected override close() {
    super.close();
    this.field = null;
  }
}
