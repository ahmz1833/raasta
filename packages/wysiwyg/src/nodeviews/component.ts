import { isSafeUrl, localize, URL_ATTRIBUTES, type ComponentMountHandle, type ComponentRenderContext, type MdxComponentSpec, type PropValue } from "@raasta/core";
import type { Node as PMNode } from "prosemirror-model";
import { NodeSelection, Plugin } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView, type NodeView, type ViewMutationRecord } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { trackNodePopover } from "../ux/popover.js";
import { button, dismissOn, h } from "./dom.js";
import { InlineAtomView } from "./inline-atom.js";
import { buildPropsForm, firstField } from "./props-form.js";
import { sanitizeHtml } from "./sanitize.js";

const SLOT = '[data-rst-slot="children"]';
const IMAGE_URL_PROPS = new Set(["src", "srcset", "poster", "background"]);

/** Omit unsafe URL props before passing them to component previews while keeping node attrs lossless. */
function safeRenderProps(props: Record<string, PropValue>, spec: MdxComponentSpec | undefined): Record<string, PropValue> {
  let out: Record<string, PropValue> | null = null;
  for (const [key, value] of Object.entries(props)) {
    if (typeof value !== "string") continue;
    const lower = key.toLowerCase();
    const isUrlProp = spec?.props?.[key]?.type === "url" || URL_ATTRIBUTES.has(lower);
    if (!isUrlProp) continue;
    const ctx = IMAGE_URL_PROPS.has(lower) ? "image" : "link";
    if (!isSafeUrl(value, ctx)) {
      out ??= { ...props };
      delete out[key];
    }
  }
  return out ?? props;
}

function renderContext(
  pctx: WysiwygPluginContext,
  props: Record<string, PropValue>,
  spec: MdxComponentSpec | undefined,
  children: DocumentFragment | null,
): ComponentRenderContext {
  const o = pctx.getOptions();
  return { props: safeRenderProps(props, spec), children, dir: o.dir, locale: o.locale, target: "editor" };
}

/** `render()` output → DOM. Strings are sanitized; elements come from host code and are trusted. */
function renderOutput(out: HTMLElement | string | null | undefined): Node | null {
  if (out == null) return null;
  if (typeof out === "string") {
    const wrap = h("div", { class: "rst-component-render" });
    wrap.append(sanitizeHtml(out));
    return wrap;
  }
  return out;
}

/** Keep one editing host: everything around the slot becomes non-editable, the slot path stays editable. */
function isolateSlot(root: HTMLElement, slot: HTMLElement) {
  root.removeAttribute("contenteditable");
  let node: HTMLElement = slot;
  while (node !== root && node.parentElement) {
    const parent = node.parentElement;
    for (const sibling of [...parent.childNodes]) {
      if (sibling === node) continue;
      if (sibling.nodeType === 1) (sibling as HTMLElement).contentEditable = "false";
      else if (sibling.nodeType === 3 && sibling.textContent?.trim()) {
        const span = h("span", { contenteditable: "false" });
        sibling.replaceWith(span);
        span.append(sibling);
      }
    }
    node = parent;
  }
}

/** Registry of open-able views, so Enter on a selected component can open its editor. */
const editors = new WeakMap<Node, { openEditor(): void }>();

export function openEditorFor(dom: Node | null): boolean {
  const ed = dom && editors.get(dom);
  if (!ed) return false;
  ed.openEditor();
  return true;
}

// ProseMirror keeps DOM focus on its root as the caret moves between editable slots.
export function componentFocusPlugin(): Plugin {
  return new Plugin({
    props: {
      decorations({ doc, selection }) {
        const { $head } = selection;
        for (let depth = $head.depth; depth > 0; depth--) {
          if ($head.node(depth).type.name !== "component_block") continue;
          const active = Decoration.node($head.before(depth), $head.after(depth), { class: "rst-component-active" });
          return DecorationSet.create(doc, [active]);
        }
        return null;
      },
    },
  });
}

export class ComponentBlockView implements NodeView {
  dom: HTMLElement;
  contentDOM?: HTMLElement;
  private spec: MdxComponentSpec | undefined;
  private header: HTMLElement;
  private preview: HTMLElement;
  private body: HTMLElement;
  private handle: ComponentMountHandle | void = undefined;
  private popover: HTMLElement | null = null;
  private disposePopover: (() => void) | null = null;
  private observer: MutationObserver | null = null;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private pctx: WysiwygPluginContext,
  ) {
    const name: string = node.attrs.name;
    this.spec = pctx.engine.registry.get(name);
    const t = pctx.engine.t;
    const locale = pctx.getOptions().locale;
    const label = this.spec ? localize(this.spec.label, locale) || name : t("component.unknown", { name });

    const propsButton = button(t("component.props"), { class: "rst-component-props-button", "data-action": "props" });
    // Keep the caret in the slot until the dialog takes focus.
    propsButton.addEventListener("mousedown", (event) => event.preventDefault());
    propsButton.addEventListener("click", () => this.openEditor());
    this.header = h(
      "div",
      { class: "rst-component-header", contenteditable: "false" },
      h("span", { class: "rst-component-label" }, label),
      h("span", { class: "rst-component-name", dir: "ltr" }, `<${name}>`),
      propsButton,
    );
    this.preview = h("div", { class: "rst-component-preview", contenteditable: "false" });
    this.body = h("div", { class: "rst-component-body" });
    if (this.spec?.hasChildren !== false) {
      this.contentDOM = h("div", { class: "rst-component-children" });
      this.body.append(this.contentDOM);
    }
    this.dom = h(
      "div",
      { class: "rst-component rst-component-block", "data-component": name, "data-has-spec": this.spec ? "true" : "false" },
      this.header,
      this.preview,
      this.body,
    );
    if (this.view.editable) {
      this.dom.tabIndex = 0;
      this.dom.setAttribute("aria-label", label);
      this.dom.addEventListener("keydown", (event) => {
        if (event.target !== this.dom || event.key !== "Enter") return;
        event.preventDefault();
        this.openEditor();
      });
      // The header may appear between pointer down and click, moving the slot under the pointer.
      this.preview.addEventListener("mousedown", (event) => {
        if (event.button !== 0) return;
        const target = event.target as Element;
        if (this.contentDOM?.contains(target) || target.closest("a, button, input, select, textarea, summary, [role=button]")) return;
        const pos = this.getPos();
        if (pos == null) return;
        event.preventDefault();
        this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
        this.view.focus();
      });
    }
    editors.set(this.dom, this);
    this.renderPreview(true);
  }

  private placeContent() {
    if (!this.contentDOM) {
      this.body.hidden = true;
      return;
    }
    const slot = this.preview.querySelector<HTMLElement>(SLOT);
    if (slot) {
      if (this.contentDOM.parentElement !== slot) slot.append(this.contentDOM);
      isolateSlot(this.preview, slot);
    } else if (this.contentDOM.parentElement !== this.body) {
      this.preview.contentEditable = "false";
      this.body.append(this.contentDOM);
    }
    this.body.hidden = !this.body.firstChild;
  }

  private renderPreview(initial: boolean) {
    const spec = this.spec;
    const ctx = renderContext(this.pctx, this.node.attrs.props ?? {}, spec, null);
    if (spec?.mount) {
      if (initial) {
        try {
          this.handle = spec.mount(this.preview, ctx);
        } catch (e) {
          console.error("[raasta] component mount failed", e);
        }
        // Framework portals may render the slot asynchronously.
        if (this.contentDOM && typeof MutationObserver !== "undefined") {
          this.observer = new MutationObserver(() => {
            if (!this.contentDOM || this.contentDOM.parentElement?.matches(SLOT)) return;
            if (this.preview.querySelector(SLOT)) this.placeContent();
          });
          this.observer.observe(this.preview, { childList: true, subtree: true });
        }
      } else this.handle?.update?.(ctx);
    } else if (spec?.render) {
      if (this.contentDOM) this.body.append(this.contentDOM);
      let out: Node | null = null;
      try {
        out = renderOutput(spec.render(ctx));
      } catch (e) {
        console.error("[raasta] component render failed", e);
      }
      this.preview.replaceChildren(...(out ? [out] : []));
    }
    this.preview.hidden = !this.preview.firstChild && !spec?.mount;
    this.placeContent();
  }

  openEditor() {
    if (this.popover || !this.view.editable) return;
    const close = () => this.closeEditor();
    const form = buildPropsForm({
      spec: this.spec,
      props: this.node.attrs.props ?? {},
      t: this.pctx.engine.t,
      locale: this.pctx.getOptions().locale,
      readOnly: !this.view.editable,
      onApply: (props) => {
        const pos = this.getPos();
        if (pos != null) this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, "props", props));
        close();
        this.view.focus();
      },
      onCancel: () => {
        close();
        this.view.focus();
      },
      onRemove: () => {
        const pos = this.getPos();
        close();
        if (pos != null) this.view.dispatch(this.view.state.tr.delete(pos, pos + this.node.nodeSize));
        this.view.focus();
      },
    });
    this.popover = h("div", { class: "rst-popover rst-props-popover", role: "dialog", dir: this.pctx.getOptions().uiDir }, form);
    this.header.append(this.popover);
    this.popover.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !this.popover?.contains(event.relatedTarget as Node)) close();
    });
    this.popover.setAttribute("aria-label", this.pctx.engine.t("component.props"));
    const dismiss = dismissOn(this.popover, close);
    const untrack = trackNodePopover(this.view, this.header, this.popover);
    this.disposePopover = () => {
      dismiss();
      untrack();
    };
    setTimeout(() => {
      if (form.isConnected) firstField(form)?.focus();
    }, 0);
  }

  private closeEditor() {
    this.disposePopover?.();
    this.disposePopover = null;
    this.popover?.remove();
    this.popover = null;
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type || node.attrs.name !== this.node.attrs.name) return false;
    const propsChanged = JSON.stringify(node.attrs.props) !== JSON.stringify(this.node.attrs.props);
    this.node = node;
    if (propsChanged) this.renderPreview(false);
    return true;
  }

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode");
  }

  deselectNode() {
    this.dom.classList.remove("ProseMirror-selectednode");
  }

  stopEvent(event: Event): boolean {
    const target = event.target as Node;
    if (this.contentDOM?.contains(target)) return false;
    return this.header.contains(target) || target === this.dom || this.preview.contains(target);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (!this.contentDOM) return true;
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target);
  }

  destroy() {
    this.closeEditor();
    this.observer?.disconnect();
    try {
      this.handle?.destroy?.();
    } catch {
      /* host cleanup errors must not break the editor */
    }
  }
}

export class ComponentInlineView extends InlineAtomView {
  private spec: MdxComponentSpec | undefined;
  private handle: ComponentMountHandle | void = undefined;
  private mounted = false;
  private disposePopover: (() => void) | null = null;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, pctx: WysiwygPluginContext) {
    super(node, view, getPos, pctx, "rst-component rst-component-inline");
    this.spec = pctx.engine.registry.get(node.attrs.name);
    this.dom.dataset.component = node.attrs.name;
    this.dom.dataset.hasSpec = this.spec ? "true" : "false";
    this.dom.removeAttribute("dir");
    editors.set(this.dom, this);
    this.render();
  }

  render() {
    const spec = this.spec;
    const children: string = this.node.attrs.children ?? "";
    const frag = document.createDocumentFragment();
    if (children) frag.append(children);
    const ctx = renderContext(this.pctx, this.node.attrs.props ?? {}, spec, frag);
    try {
      if (spec?.mount) {
        if (!this.mounted) {
          this.handle = spec.mount(this.content, ctx);
          this.mounted = true;
        } else this.handle?.update?.(ctx);
        return;
      }
      const out = spec?.render ? renderOutput(spec.render(ctx)) : null;
      if (out) {
        if (out instanceof Element) out.querySelector(SLOT)?.append(children);
        this.content.replaceChildren(out);
        return;
      }
    } catch (e) {
      console.error("[raasta] component render failed", e);
    }
    const label = spec ? localize(spec.label, this.pctx.getOptions().locale) || spec.name : this.node.attrs.name;
    this.content.replaceChildren(
      h("span", { class: "rst-component-label" }, label),
      children ? h("span", { class: "rst-component-inline-children" }, children) : "",
    );
  }

  openEditor() {
    this.selectSelf();
  }

  protected buildEditor(popover: HTMLElement) {
    const form = buildPropsForm({
      spec: this.spec,
      props: this.node.attrs.props ?? {},
      children: this.spec?.hasChildren ? (this.node.attrs.children ?? "") : undefined,
      t: this.t,
      locale: this.pctx.getOptions().locale,
      readOnly: !this.view.editable,
      onApply: (props, children) => {
        const pos = this.getPos();
        if (pos != null) {
          const tr = this.view.state.tr.setNodeAttribute(pos, "props", props);
          if (children !== undefined) tr.setNodeAttribute(pos, "children", children);
          this.view.dispatch(tr);
        }
        this.exit(1);
      },
      onCancel: () => this.exit(1),
      onRemove: () => this.remove(),
    });
    popover.classList.add("rst-props-popover");
    popover.setAttribute("aria-label", this.t("component.props"));
    popover.append(form);
    this.disposePopover = dismissOn(popover, () => this.close());
    return firstField(form);
  }

  protected override close() {
    this.disposePopover?.();
    this.disposePopover = null;
    super.close();
  }

  override destroy() {
    super.destroy();
    try {
      this.handle?.destroy?.();
    } catch {
      /* ignore host cleanup errors */
    }
  }
}
