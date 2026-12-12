import { isSafeUrl } from "@raasta/core";
import type { Node as PMNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { h } from "./dom.js";
import { InlineAtomView } from "./inline-atom.js";

/** Image with host-resolved preview URLs (`AssetAdapter.resolvePreviewUrl`, sync or async) and alt/src editing. */
export class ImageView extends InlineAtomView {
  private img: HTMLImageElement;
  private resolveSeq = 0;
  private fields: Record<string, HTMLInputElement> = {};

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, pctx: WysiwygPluginContext) {
    super(node, view, getPos, pctx, "rst-image");
    this.dom.removeAttribute("dir");
    this.img = h("img", { draggable: "false" });
    this.img.addEventListener("load", () => (this.dom.dataset.state = "loaded"));
    this.img.addEventListener("error", () => (this.dom.dataset.state = "error"));
    this.content.append(this.img);
    this.render();
  }

  render() {
    const { src, alt, title } = this.node.attrs;
    this.img.alt = alt ?? "";
    if (title) this.img.title = title;
    else this.img.removeAttribute("title");
    this.resolve(String(src ?? ""));
  }

  private applyUrl(url: string | null, unsafe = false) {
    if (unsafe) this.dom.dataset.unsafeSrc = "";
    else delete this.dom.dataset.unsafeSrc;
    if (!url || !isSafeUrl(url, "image")) {
      this.img.removeAttribute("src");
      this.dom.dataset.state = "error";
      return;
    }
    if (this.img.getAttribute("src") !== url) this.img.src = url;
    else if (this.img.complete) this.dom.dataset.state = "loaded";
  }

  private resolve(src: string) {
    const seq = ++this.resolveSeq;
    if (!src) {
      this.applyUrl(null, false);
      return;
    }
    if (!isSafeUrl(src, "image")) {
      this.applyUrl(null, true);
      return;
    }
    this.dom.dataset.state = "loading";
    const resolver = this.pctx.getOptions().assets?.resolvePreviewUrl;
    if (!resolver) {
      this.applyUrl(src);
      return;
    }
    try {
      const result = resolver(src);
      if (typeof result === "string") {
        this.applyUrl(result && isSafeUrl(result, "image") ? result : src);
        return;
      }
      void result.then(
        (resolved) => {
          if (seq !== this.resolveSeq) return;
          this.applyUrl(resolved && isSafeUrl(resolved, "image") ? resolved : src);
        },
        () => {
          if (seq !== this.resolveSeq) return;
          this.applyUrl(src);
        },
      );
    } catch {
      this.applyUrl(src);
    }
  }

  protected buildEditor(popover: HTMLElement) {
    const t = this.t;
    popover.setAttribute("aria-label", t("cmd.image"));
    const field = (name: "alt" | "src" | "title", label: string, dir: string) => {
      const input = h("input", { type: name === "src" ? "url" : "text", dir, "aria-label": label, placeholder: label, "data-field": name });
      input.value = this.node.attrs[name] ?? "";
      input.addEventListener("input", () => this.setAttr(name, name === "title" ? input.value || null : input.value));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          this.exit(1);
        }
      });
      this.fields[name] = input;
      return h("label", { class: "rst-popover-field" }, h("span", {}, label), input);
    };
    popover.append(field("alt", t("image.alt"), "auto"), field("src", t("image.src"), "ltr"), field("title", t("link.title"), "auto"));
    return this.fields.alt ?? null;
  }

  protected override syncEditor() {
    for (const [name, input] of Object.entries(this.fields)) {
      const v = this.node.attrs[name] ?? "";
      if (input.value !== v && document.activeElement !== input) input.value = v;
    }
  }

  protected override close() {
    super.close();
    this.fields = {};
  }

  override destroy() {
    this.resolveSeq++;
    super.destroy();
  }
}
