import { Plugin, TextSelection, type EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { openLinkSafely } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { linkRangeAt } from "./commands.js";
import { directionAt } from "./bidi.js";
import { createIcon } from "./icons.js";
import { linkPopoverKey, type LinkPopoverMeta, type LinkPopoverState } from "./link-popover-state.js";
import { boundaryFor, mountFloating, placeFloating, rangeBox, trackViewport, uid } from "./popover.js";
import { focusWithin, onFocusChange, type UxRuntime } from "./runtime.js";
import { editable, isSafeUrl, types } from "./util.js";

const CLOSED: LinkPopoverState = { editing: false, from: 0, to: 0 };

class LinkPopoverView {
  readonly dom: HTMLElement;
  private preview: HTMLElement;
  private form: HTMLFormElement;
  private urlInput: HTMLInputElement;
  private titleInput: HTMLInputElement;
  private error: HTMLElement;
  private hrefLabel: HTMLAnchorElement;
  private removeBtn: HTMLButtonElement;
  private wasEditing = false;
  private range: { from: number; to: number } | null = null;
  private dispose: Array<() => void> = [];

  constructor(
    private view: EditorView,
    private ctx: WysiwygPluginContext,
    private runtime: UxRuntime,
  ) {
    const doc = (view.dom as HTMLElement).ownerDocument;
    const t = (k: string) => ctx.engine.t(k);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      return e;
    };
    const button = (icon: string, label: string, action: string) => {
      const b = el("button", "rst-btn");
      b.type = "button";
      b.dataset.action = action;
      b.setAttribute("aria-label", label);
      b.title = label;
      b.appendChild(createIcon(doc, icon));
      return b;
    };

    this.dom = el("div", "rst-link-popover");
    this.dom.setAttribute("role", "dialog");
    this.dom.setAttribute("aria-label", t("cmd.link"));
    this.dom.setAttribute("contenteditable", "false");
    this.dom.hidden = true;

    this.preview = el("div", "rst-link-preview");
    this.hrefLabel = el("a", "rst-link-href");
    this.hrefLabel.dir = "ltr";
    this.hrefLabel.target = "_blank";
    this.hrefLabel.rel = "noopener noreferrer nofollow";
    const editBtn = button("edit", t("link.edit"), "edit");
    const openBtn = button("open", t("link.open"), "open");
    const unlinkBtn = button("remove", t("link.remove"), "remove");
    this.preview.append(this.hrefLabel, openBtn, editBtn, unlinkBtn);
    editBtn.addEventListener("click", () => this.view.dispatch(this.view.state.tr.setMeta(linkPopoverKey, { open: true })));
    openBtn.addEventListener("click", () => this.open());
    // The label is a real anchor for accessibility, but navigation must go through the host hook.
    this.hrefLabel.addEventListener("click", (e) => {
      e.preventDefault();
      this.open();
    });
    unlinkBtn.addEventListener("click", () => this.remove());
    this.preview.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest("button")) e.preventDefault();
    });

    this.form = el("form", "rst-link-form");
    this.form.noValidate = true;
    const urlId = uid("rst-link-url");
    const titleId = uid("rst-link-title");
    const urlLabel = el("label");
    urlLabel.htmlFor = urlId;
    urlLabel.textContent = t("link.url");
    this.urlInput = el("input", "rst-input");
    this.urlInput.id = urlId;
    this.urlInput.type = "text";
    this.urlInput.inputMode = "url";
    this.urlInput.dir = "ltr";
    this.urlInput.autocomplete = "off";
    this.urlInput.spellcheck = false;
    this.urlInput.placeholder = "https://";
    const titleLabel = el("label");
    titleLabel.htmlFor = titleId;
    titleLabel.textContent = t("link.title");
    this.titleInput = el("input", "rst-input");
    this.titleInput.id = titleId;
    this.titleInput.type = "text";
    this.titleInput.dir = "auto";
    this.error = el("div", "rst-link-error");
    this.error.id = uid("rst-link-error");
    this.error.setAttribute("role", "alert");
    this.error.hidden = true;
    this.urlInput.setAttribute("aria-describedby", this.error.id);
    const heading = el("div", "rst-link-heading");
    heading.append(createIcon(doc, "link"), t("cmd.link"));
    const actions = el("div", "rst-link-actions");
    const cancel = el("button", "rst-btn");
    cancel.type = "button";
    cancel.dataset.action = "cancel";
    cancel.textContent = t("cancel");
    cancel.addEventListener("click", () => this.close(true));
    const apply = el("button", "rst-btn rst-btn-primary");
    apply.type = "submit";
    apply.dataset.action = "apply";
    apply.textContent = t("link.apply");
    this.removeBtn = button("remove", t("link.remove"), "remove");
    this.removeBtn.addEventListener("click", () => this.remove());
    actions.append(this.removeBtn, cancel, apply);
    this.form.append(heading, urlLabel, this.urlInput, titleLabel, this.titleInput, this.error, actions);
    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.apply();
    });
    this.form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.close(true);
      }
    });
    this.urlInput.addEventListener("input", () => {
      this.error.hidden = true;
      this.urlInput.removeAttribute("aria-invalid");
    });

    this.dom.append(this.preview, this.form);
    this.dispose.push(trackViewport(view, () => this.position()));
    this.dispose.push(onFocusChange(view, [this.dom], () => this.onFocusChange()));
    this.update(view);
  }

  private state(): LinkPopoverState {
    return linkPopoverKey.getState(this.view.state) ?? CLOSED;
  }

  private onFocusChange(): void {
    if (this.state().editing && !focusWithin(this.view, this.dom)) {
      this.view.dispatch(this.view.state.tr.setMeta(linkPopoverKey, { close: true }));
      return;
    }
    this.update(this.view);
  }

  private currentLink(state: EditorState) {
    const sel = state.selection;
    if (!sel.empty) return null;
    return linkRangeAt(state, sel.from);
  }

  update(view: EditorView): void {
    this.view = view;
    const state = view.state;
    const s = this.state();
    const canEdit = editable(view, this.ctx);
    if (s.editing && canEdit) {
      this.range = { from: s.from, to: s.to };
      const link = s.from < s.to ? linkRangeAt(state, s.from + (s.to > s.from ? 1 : 0)) : null;
      const existing = link && link.from <= s.from && link.to >= s.to ? link : null;
      this.preview.hidden = true;
      this.form.hidden = false;
      this.removeBtn.hidden = !existing;
      if (!this.wasEditing) {
        this.urlInput.value = (existing?.mark.attrs.href as string) ?? "";
        this.titleInput.value = (existing?.mark.attrs.title as string | null) ?? "";
        this.error.hidden = true;
        this.urlInput.removeAttribute("aria-invalid");
        this.show();
        this.urlInput.focus();
        this.urlInput.select();
      } else this.show();
      this.wasEditing = true;
      return;
    }
    this.wasEditing = false;
    const link = this.currentLink(state);
    if (!link || !this.ctx.getOptions().chrome.bubbleMenu || !focusWithin(view, this.dom) || !canEdit) {
      this.dom.hidden = true;
      return;
    }
    this.range = { from: link.from, to: link.to };
    const href = String(link.mark.attrs.href ?? "");
    this.hrefLabel.textContent = href;
    if (isSafeUrl(href)) this.hrefLabel.href = href;
    else this.hrefLabel.removeAttribute("href");
    this.preview.hidden = false;
    this.form.hidden = true;
    this.show();
  }

  private show(): void {
    mountFloating(this.view, this.dom);
    this.dom.hidden = false;
    this.dom.setAttribute("dir", this.ctx.getOptions().uiDir);
    this.position();
  }

  private position(): void {
    if (this.dom.hidden || !this.range) return;
    const box = rangeBox(this.view, this.range.from, this.range.to);
    if (!box) return;
    const dir = directionAt(this.view.state, this.range.from, this.ctx.getOptions().dir);
    const boundary = boundaryFor(this.view);
    this.dom.style.maxHeight = `${Math.max(0, boundary.bottom - boundary.top - 10)}px`;
    this.dom.style.maxWidth = `${Math.max(0, boundary.right - boundary.left - 10)}px`;
    placeFloating(this.dom, box, { side: "bottom", align: "start", dir, boundary });
  }

  private close(focusEditor: boolean): void {
    this.view.dispatch(this.view.state.tr.setMeta(linkPopoverKey, { close: true } satisfies LinkPopoverMeta));
    if (focusEditor) this.view.focus();
  }

  private selectRange(): void {
    if (!this.range) return;
    const { from, to } = this.range;
    const state = this.view.state;
    const max = state.doc.content.size;
    this.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, Math.min(from, max), Math.min(to, max))));
  }

  private apply(): void {
    const href = this.urlInput.value.trim();
    if (!href) {
      this.remove();
      return;
    }
    if (!isSafeUrl(href)) {
      this.error.textContent = this.ctx.engine.t("link.invalid");
      this.error.hidden = false;
      this.urlInput.setAttribute("aria-invalid", "true");
      this.position();
      this.urlInput.focus();
      return;
    }
    this.selectRange();
    const title = this.titleInput.value.trim();
    this.runtime.run(this.view, "link", title ? { href, title } : { href });
    this.close(true);
  }

  private remove(): void {
    this.selectRange();
    const sel = this.view.state.selection;
    const t = types(this.view.state.schema);
    if (!sel.empty) this.view.dispatch(this.view.state.tr.removeMark(sel.from, sel.to, t.link));
    else this.runtime.run(this.view, "link", {});
    this.close(true);
  }

  private open(): void {
    const href = this.hrefLabel.getAttribute("href") ?? "";
    openLinkSafely(href, this.ctx.engine.openLink, this.dom.ownerDocument.defaultView);
  }

  destroy(): void {
    for (const d of this.dispose) d();
    this.dom.remove();
  }
}

export function createLinkPopoverPlugin(ctx: WysiwygPluginContext, runtime: UxRuntime): Plugin<LinkPopoverState> {
  return new Plugin<LinkPopoverState>({
    key: linkPopoverKey,
    state: {
      init: () => CLOSED,
      apply(tr, prev, _old, next) {
        const meta = tr.getMeta(linkPopoverKey) as LinkPopoverMeta | undefined;
        if (meta && "open" in meta) {
          const sel = next.selection;
          const range = sel.empty ? (linkRangeAt(next, sel.from) ?? { from: sel.from, to: sel.to }) : { from: sel.from, to: sel.to };
          return { editing: true, from: range.from, to: range.to };
        }
        if (meta && "close" in meta) return CLOSED;
        if (!prev.editing) return prev;
        let { from, to } = prev;
        if (tr.docChanged) {
          from = tr.mapping.map(from, -1);
          to = tr.mapping.map(to, 1);
        }
        if (tr.selectionSet && !tr.getMeta("pointer") && (next.selection.from < from || next.selection.to > to)) return CLOSED;
        if (tr.selectionSet && tr.getMeta("pointer")) return CLOSED;
        return from === prev.from && to === prev.to ? prev : { editing: true, from, to };
      },
    },
    view: (view) => new LinkPopoverView(view, ctx, runtime),
    props: {
      handleKeyDown(view, event) {
        if (event.key === "Escape" && linkPopoverKey.getState(view.state)?.editing) {
          view.dispatch(view.state.tr.setMeta(linkPopoverKey, { close: true }));
          return true;
        }
        return false;
      },
    },
  });
}
