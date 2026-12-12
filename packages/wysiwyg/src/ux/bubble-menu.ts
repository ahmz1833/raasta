import { Plugin, PluginKey, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { CommandId } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { createIcon, directionIconPath } from "./icons.js";
import { linkPopoverKey } from "./link-popover-state.js";
import { boundaryFor, mountFloating, placeFloating, rangeBox, trackViewport } from "./popover.js";
import { focusWithin, onFocusChange, type UxRuntime } from "./runtime.js";
import { editable, features } from "./util.js";

export const bubbleMenuKey = new PluginKey("rst-bubble-menu");

interface Item {
  id: CommandId;
  key: string;
  visible?: (ctx: WysiwygPluginContext) => boolean;
}

const ITEMS: Item[] = [
  { id: "bold", key: "cmd.bold" },
  { id: "italic", key: "cmd.italic" },
  { id: "strike", key: "cmd.strike", visible: (c) => features(c).strikethrough },
  { id: "code", key: "cmd.code" },
  { id: "link", key: "cmd.link" },
  { id: "inlineMath", key: "cmd.inlineMath", visible: (c) => features(c).math },
  { id: "toggleDir", key: "cmd.toggleDir" },
  { id: "clearFormatting", key: "cmd.clearFormatting" },
];

class BubbleMenuView {
  readonly dom: HTMLElement;
  private buttons: Array<{ el: HTMLButtonElement; item: Item }> = [];
  private mouseDown = false;
  /** Escape hides the menu until the selection changes. */
  dismissed = false;
  private lastSel = "";
  private dispose: Array<() => void> = [];

  constructor(
    private view: EditorView,
    private ctx: WysiwygPluginContext,
    private runtime: UxRuntime,
  ) {
    const doc = (view.dom as HTMLElement).ownerDocument;
    this.dom = doc.createElement("div");
    this.dom.className = "rst-bubble-menu";
    this.dom.setAttribute("role", "toolbar");
    this.dom.setAttribute("contenteditable", "false");
    this.dom.hidden = true;
    this.dom.addEventListener("mousedown", (e) => e.preventDefault());
    this.dom.addEventListener("keydown", (e) => this.onKey(e));
    for (const item of ITEMS) {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "rst-btn";
      b.dataset.command = item.id;
      b.tabIndex = -1;
      b.appendChild(createIcon(doc, item.id));
      b.addEventListener("click", () => this.run(item));
      this.dom.appendChild(b);
      this.buttons.push({ el: b, item });
    }

    const dom = view.dom as HTMLElement;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.mouseDown = true;
      this.dom.hidden = true;
    };
    const onUp = () => {
      if (!this.mouseDown) return;
      this.mouseDown = false;
      this.update(this.view);
    };
    dom.addEventListener("mousedown", onDown);
    doc.addEventListener("mouseup", onUp, true);
    this.dispose.push(() => {
      dom.removeEventListener("mousedown", onDown);
      doc.removeEventListener("mouseup", onUp, true);
    });
    this.dispose.push(trackViewport(view, () => this.position()));
    this.dispose.push(onFocusChange(view, [this.dom], () => this.update(this.view)));
    this.update(view);
  }

  private run(item: Item): void {
    this.runtime.run(this.view, item.id);
    if (item.id !== "link") this.view.focus();
  }

  focusFirst(): boolean {
    if (this.dom.hidden) return false;
    const first = this.buttons.find((b) => !b.el.hidden && !b.el.disabled);
    if (!first) return false;
    this.buttons.forEach((b) => (b.el.tabIndex = -1));
    first.el.tabIndex = 0;
    first.el.focus();
    return true;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      this.dismissed = true;
      this.view.focus();
      this.update(this.view);
      return;
    }
    const visible = this.buttons.filter((b) => !b.el.hidden);
    const idx = visible.findIndex((b) => b.el === e.target);
    if (idx < 0) return;
    const rtl = this.dom.getAttribute("dir") === "rtl";
    let next = -1;
    if (e.key === "ArrowRight") next = idx + (rtl ? -1 : 1);
    else if (e.key === "ArrowLeft") next = idx + (rtl ? 1 : -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = visible.length - 1;
    else return;
    e.preventDefault();
    const target = visible[(next + visible.length) % visible.length]!;
    visible.forEach((b) => (b.el.tabIndex = -1));
    target.el.tabIndex = 0;
    target.el.focus();
  }

  update(view: EditorView): void {
    this.view = view;
    const state = view.state;
    const sel = state.selection;
    const key = `${sel.from}:${sel.to}`;
    if (key !== this.lastSel) {
      this.lastSel = key;
      this.dismissed = false;
    }
    const show =
      this.ctx.getOptions().chrome.bubbleMenu &&
      editable(view, this.ctx) &&
      sel instanceof TextSelection &&
      !sel.empty &&
      !sel.$from.parent.type.spec.code &&
      !sel.$to.parent.type.spec.code &&
      !this.mouseDown &&
      !this.dismissed &&
      !linkPopoverKey.getState(state)?.editing &&
      focusWithin(view, this.dom);
    if (!show) {
      this.dom.hidden = true;
      return;
    }
    mountFloating(view, this.dom);
    this.dom.hidden = false;
    this.dom.setAttribute("dir", this.ctx.getOptions().uiDir);
    this.dom.setAttribute("aria-label", this.ctx.engine.t("menu.bubble.label"));
    const info = this.runtime.selection(state);
    for (const { el, item } of this.buttons) {
      let label = this.ctx.engine.t(item.key);
      if (item.id === "toggleDir") {
        const { dir, dirOverride } = info;
        el.dataset.dir = dir;
        el.dataset.dirOverride = dirOverride;
        el.querySelector("path")?.setAttribute("d", directionIconPath(dir, dirOverride));
        const t = this.ctx.engine.t;
        const stateLabel = dirOverride === "auto"
          ? `${t(`dir.${dir}`)} (${t("dir.auto")})`
          : t(dirOverride === "rtl" ? "dir.forceRtl" : "dir.forceLtr");
        label += ` — ${stateLabel}`;
      }
      el.setAttribute("aria-label", label);
      el.title = label;
      el.hidden = item.visible ? !item.visible(this.ctx) : false;
      const active = info.active[item.id];
      el.setAttribute("aria-pressed", String(!!active));
      el.disabled = !this.runtime.can(state, item.id);
    }
    if (!this.buttons.some((b) => b.el.tabIndex === 0 && !b.el.hidden)) {
      const first = this.buttons.find((b) => !b.el.hidden);
      if (first) first.el.tabIndex = 0;
    }
    this.position();
  }

  private position(): void {
    if (this.dom.hidden) return;
    const { from, to } = this.view.state.selection;
    const box = rangeBox(this.view, from, to);
    if (!box) return;
    placeFloating(this.dom, box, { side: "top", align: "center", dir: this.ctx.getOptions().uiDir, boundary: boundaryFor(this.view) });
  }

  destroy(): void {
    for (const d of this.dispose) d();
    this.dom.remove();
  }
}

export function createBubbleMenuPlugin(ctx: WysiwygPluginContext, runtime: UxRuntime): Plugin {
  let current: BubbleMenuView | null = null;
  return new Plugin({
    key: bubbleMenuKey,
    view(view) {
      current = new BubbleMenuView(view, ctx, runtime);
      const v = current;
      return {
        update: (u) => v.update(u),
        destroy: () => {
          v.destroy();
          if (current === v) current = null;
        },
      };
    },
    props: {
      handleKeyDown(view, event) {
        if (!current || current.dom.hidden) return false;
        if (event.key === "F10" && event.altKey) return current.focusFirst();
        if (event.key === "Escape") {
          current.dismissed = true;
          current.update(view);
          return true;
        }
        return false;
      },
    },
  });
}
