import { NodeSelection, Plugin, PluginKey, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { CommandArg, CommandId } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { directionAt } from "./bidi.js";
import { createIcon } from "./icons.js";
import { boundaryFor, floatingHost, mountFloating, placeFloating } from "./popover.js";
import type { UxRuntime } from "./runtime.js";
import { editable } from "./util.js";

export const blockHandlesKey = new PluginKey("rst-block-handles");

interface TurnInto {
  id: string;
  labelKey: string;
  icon: string;
  command: CommandId;
  args?: unknown;
}

const TURN_INTO: TurnInto[] = [
  { id: "paragraph", labelKey: "cmd.paragraph", icon: "paragraph", command: "paragraph" },
  { id: "heading1", labelKey: "cmd.heading1", icon: "heading1", command: "heading", args: { level: 1 } },
  { id: "heading2", labelKey: "cmd.heading2", icon: "heading2", command: "heading", args: { level: 2 } },
  { id: "heading3", labelKey: "cmd.heading3", icon: "heading3", command: "heading", args: { level: 3 } },
  { id: "blockquote", labelKey: "cmd.blockquote", icon: "blockquote", command: "blockquote" },
  { id: "bulletList", labelKey: "cmd.bulletList", icon: "bulletList", command: "bulletList" },
  { id: "orderedList", labelKey: "cmd.orderedList", icon: "orderedList", command: "orderedList" },
  { id: "codeBlock", labelKey: "cmd.codeBlock", icon: "codeBlock", command: "codeBlock" },
];

class BlockHandleView {
  private handle: HTMLButtonElement;
  private menu: HTMLElement;
  /** Top-level block position the handle currently points at. */
  private target: number | null = null;
  private dispose: Array<() => void> = [];

  constructor(
    private view: EditorView,
    private ctx: WysiwygPluginContext,
    private runtime: UxRuntime,
  ) {
    const doc = (view.dom as HTMLElement).ownerDocument;
    this.handle = doc.createElement("button");
    this.handle.type = "button";
    this.handle.className = "rst-block-handle";
    this.handle.draggable = true;
    this.handle.hidden = true;
    this.handle.appendChild(createIcon(doc, "drag"));
    this.handle.addEventListener("mousedown", (e) => e.stopPropagation());
    this.handle.addEventListener("click", () => this.toggleMenu());
    this.handle.addEventListener("dragstart", (e) => this.onDragStart(e));
    this.handle.addEventListener("dragend", () => (this.handle.hidden = true));

    this.menu = doc.createElement("div");
    this.menu.className = "rst-block-menu";
    this.menu.setAttribute("role", "menu");
    this.menu.hidden = true;
    this.menu.addEventListener("mousedown", (e) => e.preventDefault());
    this.menu.addEventListener("keydown", (e) => this.onMenuKey(e));

    const dom = view.dom as HTMLElement;
    const onMove = (e: MouseEvent) => this.onMouseMove(e);
    const onLeave = (e: MouseEvent) => {
      const to = e.relatedTarget as Node | null;
      if (to && (this.handle.contains(to) || this.menu.contains(to))) return;
      if (this.menu.hidden) this.handle.hidden = true;
    };
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!this.menu.hidden && !this.menu.contains(t) && !this.handle.contains(t)) this.closeMenu(false);
    };
    dom.addEventListener("mousemove", onMove);
    dom.addEventListener("mouseleave", onLeave);
    doc.addEventListener("mousedown", onDocDown, true);
    this.dispose.push(() => {
      dom.removeEventListener("mousemove", onMove);
      dom.removeEventListener("mouseleave", onLeave);
      doc.removeEventListener("mousedown", onDocDown, true);
    });
  }

  private enabled(): boolean {
    return this.ctx.getOptions().chrome.blockHandles && editable(this.view, this.ctx);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.enabled() || !this.menu.hidden) return;
    const hit = this.view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!hit) return;
    const $pos = this.view.state.doc.resolve(hit.inside >= 0 ? hit.inside : hit.pos);
    const pos = $pos.depth >= 1 ? $pos.before(1) : hit.inside >= 0 ? hit.inside : null;
    if (pos == null || !this.view.state.doc.nodeAt(pos)) return;
    this.showAt(pos);
  }

  private showAt(pos: number): void {
    const dom = this.view.nodeDOM(pos) as HTMLElement | null;
    if (!dom || dom.nodeType !== 1) return;
    this.target = pos;
    const t = this.ctx.engine.t;
    this.handle.setAttribute("aria-label", t("block.handle"));
    this.handle.title = t("block.handle");
    mountFloating(this.view, this.handle);
    this.handle.hidden = false;
    const r = dom.getBoundingClientRect();
    const dir = directionAt(this.view.state, Math.min(pos + 1, this.view.state.doc.content.size), this.ctx.getOptions().dir);
    // Sits in the inline-start gutter; `end` alignment against a zero-width box at the start edge.
    const edge = dir === "rtl" ? r.right : r.left;
    const w = this.handle.offsetWidth || 20;
    const box = dir === "rtl" ? { left: edge + 4, right: edge + 4 + w, top: r.top, bottom: r.top } : { left: edge - 4 - w, right: edge - 4, top: r.top, bottom: r.top };
    placeFloating(this.handle, box, { side: "bottom", align: "start", dir: "ltr", gap: 0, boundary: boundaryFor(this.view) });
  }

  private onDragStart(e: DragEvent): void {
    if (this.target == null || !e.dataTransfer) return;
    const view = this.view;
    const sel = NodeSelection.create(view.state.doc, this.target);
    view.dispatch(view.state.tr.setSelection(sel));
    const slice = sel.content();
    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.setData("text/plain", sel.node.textContent);
    const dom = view.nodeDOM(this.target) as HTMLElement | null;
    if (dom && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(dom, 0, 0);
    // ProseMirror's own drop handler moves `view.dragging` content.
    view.dragging = { slice, move: true };
  }

  private toggleMenu(): void {
    if (!this.menu.hidden) {
      this.closeMenu(true);
      return;
    }
    if (this.target == null) return;
    this.buildMenu();
    mountFloating(this.view, this.menu);
    this.menu.hidden = false;
    this.menu.setAttribute("dir", this.ctx.getOptions().uiDir);
    const r = this.handle.getBoundingClientRect();
    placeFloating(this.menu, r, { side: "bottom", align: "start", dir: this.ctx.getOptions().uiDir, boundary: boundaryFor(this.view) });
    this.menu.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }

  private closeMenu(focusHandle: boolean): void {
    this.menu.hidden = true;
    if (focusHandle) this.handle.focus();
  }

  private buildMenu(): void {
    const doc = this.menu.ownerDocument;
    const t = this.ctx.engine.t;
    this.menu.replaceChildren();
    this.menu.setAttribute("aria-label", t("block.menu"));
    const item = (icon: string, label: string, action: string, run: () => void) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "rst-block-menu-item";
      b.setAttribute("role", "menuitem");
      b.dataset.action = action;
      b.tabIndex = -1;
      b.appendChild(createIcon(doc, icon));
      const span = doc.createElement("span");
      span.textContent = label;
      b.appendChild(span);
      b.addEventListener("click", () => {
        run();
        this.closeMenu(false);
        this.handle.hidden = true;
        this.view.focus();
      });
      this.menu.appendChild(b);
    };
    const header = doc.createElement("div");
    header.className = "rst-block-menu-label";
    header.setAttribute("role", "presentation");
    header.textContent = t("block.turnInto");
    this.menu.appendChild(header);
    for (const ti of TURN_INTO) {
      if (!this.runtime.can(this.stateAtTarget(), ti.command)) continue;
      item(ti.icon, t(ti.labelKey), `turn-${ti.id}`, () => {
        this.selectTarget();
        this.runtime.run(this.view, ti.command, ti.args as CommandArg<CommandId>);
      });
    }
    item("duplicate", t("block.duplicate"), "duplicate", () => this.duplicate());
    item("deleteTable", t("block.delete"), "delete", () => this.remove());
  }

  private stateAtTarget() {
    const state = this.view.state;
    if (this.target == null) return state;
    const sel = TextSelection.near(state.doc.resolve(Math.min(this.target + 1, state.doc.content.size)));
    return state.apply(state.tr.setSelection(sel));
  }

  private selectTarget(): void {
    if (this.target == null) return;
    const state = this.view.state;
    this.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(Math.min(this.target + 1, state.doc.content.size)))));
  }

  private duplicate(): void {
    if (this.target == null) return;
    const state = this.view.state;
    const node = state.doc.nodeAt(this.target);
    if (!node) return;
    this.view.dispatch(state.tr.insert(this.target + node.nodeSize, node.copy(node.content)).scrollIntoView());
  }

  private remove(): void {
    if (this.target == null) return;
    const state = this.view.state;
    const node = state.doc.nodeAt(this.target);
    if (!node) return;
    const tr = state.tr.delete(this.target, this.target + node.nodeSize);
    if (tr.doc.childCount === 0 || (tr.doc.childCount === 1 && tr.doc.firstChild?.type.name === "frontmatter")) {
      tr.insert(tr.doc.content.size, state.schema.nodes.paragraph!.create());
    }
    this.view.dispatch(tr.scrollIntoView());
  }

  private onMenuKey(e: KeyboardEvent): void {
    const items = [...this.menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const idx = items.indexOf(e.target as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      this.closeMenu(true);
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || !items.length) return;
    e.preventDefault();
    items[(idx + step + items.length) % items.length]!.focus();
  }

  update(view: EditorView): void {
    this.view = view;
    if (!this.enabled()) {
      this.handle.hidden = true;
      this.menu.hidden = true;
      return;
    }
    if (this.target != null && this.target > view.state.doc.content.size) this.target = null;
    if (!this.handle.hidden && this.target != null && !this.handle.isConnected) floatingHost(view).appendChild(this.handle);
  }

  destroy(): void {
    for (const d of this.dispose) d();
    this.handle.remove();
    this.menu.remove();
  }
}

export function createBlockHandlesPlugin(ctx: WysiwygPluginContext, runtime: UxRuntime): Plugin {
  return new Plugin({
    key: blockHandlesKey,
    view: (view) => new BlockHandleView(view, ctx, runtime),
  });
}
