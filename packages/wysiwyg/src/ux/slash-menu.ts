import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { Slice } from "prosemirror-model";
import type { WysiwygPluginContext } from "./contract.js";
import { directionAt } from "./bidi.js";
import { iconFor } from "./icons.js";
import { boundaryFor, mountFloating, placeFloating, rangeBox, trackViewport, uid } from "./popover.js";
import { onFocusChange, type UxRuntime } from "./runtime.js";
import { buildSlashItems, filterSlashItems, type SlashItem } from "./slash-items.js";
import { charBefore, editable, inCodeContext } from "./util.js";

export interface SlashState {
  active: boolean;
  /** Position of the `/` character. */
  from: number;
  query: string;
  index: number;
  /** Query length at the last time anything matched; used to auto-close. */
  lastHit: number;
}

type SlashMeta = { open: number } | { close: true } | { index: number };

const INACTIVE: SlashState = { active: false, from: 0, query: "", index: 0, lastHit: 0 };

export const slashKey = new PluginKey<SlashState>("rst-slash");

export function slashItemsFor(ctx: WysiwygPluginContext, state: EditorState): SlashItem[] {
  const s = slashKey.getState(state);
  return filterSlashItems(buildSlashItems(ctx, state), s?.query ?? "");
}

function nextState(tr: import("prosemirror-state").Transaction, prev: SlashState, next: EditorState, ctx: WysiwygPluginContext): SlashState {
  const meta = tr.getMeta(slashKey) as SlashMeta | undefined;
  if (meta && "open" in meta) return { active: true, from: meta.open, query: "", index: 0, lastHit: 0 };
  if (meta && "close" in meta) return INACTIVE;
  if (!prev.active) return prev;
  if (meta && "index" in meta) return { ...prev, index: meta.index };
  if (!tr.docChanged && !tr.selectionSet) return prev;
  const mapped = tr.mapping.mapResult(prev.from, 1);
  if (mapped.deletedAfter) return INACTIVE;
  const from = mapped.pos;
  const sel = next.selection;
  if (!sel.empty || sel.from <= from) return INACTIVE;
  const $slash = next.doc.resolve(from);
  if (!$slash.sameParent(sel.$from) || next.doc.textBetween(from, from + 1, "", "") !== "/") return INACTIVE;
  const query = next.doc.textBetween(from + 1, sel.from, " ", " ");
  if (/^\s/.test(query) || /\s\s/.test(query) || query.length > 48) return INACTIVE;
  if (query === prev.query) return from === prev.from ? prev : { ...prev, from };
  const hits = filterSlashItems(buildSlashItems(ctx, next), query).length;
  if (!hits && query.length - prev.lastHit > 3) return INACTIVE;
  return { active: true, from, query, index: 0, lastHit: hits ? query.length : prev.lastHit };
}

/** Insert a Markdown snippet at the cursor, replacing the block when it is empty. */
export function insertMarkdownAt(view: EditorView, ctx: WysiwygPluginContext, markdown: string): void {
  const fragment = ctx.parseMarkdown(markdown);
  const state = view.state;
  const { $from } = state.selection;
  const tr = state.tr;
  if ($from.parent.isTextblock && $from.parent.content.size === 0 && $from.depth > 0) {
    tr.replaceRange($from.before(), $from.after(), new Slice(fragment, 0, 0));
  } else {
    tr.replaceSelection(new Slice(fragment, 0, 0));
  }
  view.dispatch(tr.scrollIntoView());
}

export function executeSlashItem(view: EditorView, item: SlashItem, runtime: UxRuntime): void {
  const ctx = runtime.ctx;
  const s = slashKey.getState(view.state);
  const tr = view.state.tr.setMeta(slashKey, { close: true });
  if (s?.active) tr.delete(s.from, Math.max(s.from + 1, view.state.selection.from));
  view.dispatch(tr);
  const a = item.action;
  switch (a.kind) {
    case "command":
      runtime.run(view, a.command, a.args as never);
      break;
    case "component":
      runtime.run(view, "component", { name: a.name });
      break;
    case "markdown":
      insertMarkdownAt(view, ctx, a.markdown);
      break;
    case "run":
      a.run(ctx.engine.editor);
      break;
    case "image":
      void ctx.engine.pickAssets("image").then((refs) => {
        const ref = refs?.[0];
        if (!ref) return;
        const args: { src: string; alt?: string; title?: string } = { src: ref.url };
        if (ref.alt) args.alt = ref.alt;
        if (ref.title) args.title = ref.title;
        runtime.run(view, "image", args);
      });
      break;
  }
  view.focus();
}

class SlashMenuView {
  readonly dom: HTMLElement;
  readonly id = uid("rst-slash");
  items: SlashItem[] = [];
  private renderedKey = "";
  private dispose: Array<() => void> = [];

  constructor(
    private view: EditorView,
    private ctx: WysiwygPluginContext,
    private runtime: UxRuntime,
  ) {
    const doc = (view.dom as HTMLElement).ownerDocument;
    this.dom = doc.createElement("div");
    this.dom.className = "rst-slash-menu";
    this.dom.id = this.id;
    this.dom.setAttribute("role", "listbox");
    this.dom.setAttribute("contenteditable", "false");
    this.dom.hidden = true;
    this.dom.addEventListener("mousedown", (e) => e.preventDefault());
    this.dom.addEventListener("click", (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLElement>("[role=option]");
      const item = opt && this.items[Number(opt.dataset.index)];
      if (item) executeSlashItem(this.view, item, this.runtime);
    });
    this.dom.addEventListener("mousemove", (e) => {
      const opt = (e.target as HTMLElement).closest<HTMLElement>("[role=option]");
      const index = opt ? Number(opt.dataset.index) : -1;
      const s = slashKey.getState(this.view.state);
      if (index >= 0 && s && s.index !== index) this.view.dispatch(this.view.state.tr.setMeta(slashKey, { index }));
    });
    this.dispose.push(trackViewport(view, () => this.position()));
    this.dispose.push(
      onFocusChange(view, [this.dom], () => {
        if (!this.view.hasFocus() && slashKey.getState(this.view.state)?.active) {
          this.view.dispatch(this.view.state.tr.setMeta(slashKey, { close: true }));
        }
      }),
    );
    this.update(view);
  }

  optionId(i: number): string {
    return `${this.id}-opt-${i}`;
  }

  update(view: EditorView): void {
    this.view = view;
    const s = slashKey.getState(view.state);
    if (!s?.active || !editable(view, this.ctx)) {
      this.dom.hidden = true;
      this.renderedKey = "";
      return;
    }
    this.items = filterSlashItems(buildSlashItems(this.ctx, view.state), s.query);
    const key = `${s.query}\u0000${this.items.map((i) => i.id).join(",")}`;
    if (key !== this.renderedKey) {
      this.render(s.query === "");
      this.renderedKey = key;
    }
    const index = this.items.length ? ((s.index % this.items.length) + this.items.length) % this.items.length : -1;
    this.dom.querySelectorAll<HTMLElement>("[role=option]").forEach((el) => {
      const on = Number(el.dataset.index) === index;
      el.setAttribute("aria-selected", String(on));
      if (on && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
    });
    mountFloating(view, this.dom);
    this.dom.hidden = false;
    this.dom.setAttribute("dir", this.ctx.getOptions().uiDir);
    this.dom.setAttribute("aria-label", this.ctx.engine.t("menu.slash.label"));
    this.position();
  }

  private render(grouped: boolean): void {
    const doc = this.dom.ownerDocument;
    this.dom.replaceChildren();
    if (!this.items.length) {
      const empty = doc.createElement("div");
      empty.className = "rst-slash-empty";
      empty.setAttribute("role", "presentation");
      empty.textContent = this.ctx.engine.t("menu.slash.empty");
      this.dom.appendChild(empty);
      return;
    }
    let group = "";
    this.items.forEach((item, i) => {
      if (grouped && item.group !== group) {
        group = item.group;
        const h = doc.createElement("div");
        h.className = "rst-slash-group";
        h.setAttribute("role", "presentation");
        h.textContent = item.groupLabel;
        this.dom.appendChild(h);
      }
      const opt = doc.createElement("div");
      opt.className = "rst-slash-item";
      opt.id = this.optionId(i);
      opt.setAttribute("role", "option");
      opt.dataset.slashId = item.id;
      opt.dataset.index = String(i);
      opt.setAttribute("aria-selected", "false");
      const icon = doc.createElement("span");
      icon.className = "rst-slash-icon";
      icon.appendChild(iconFor(doc, item.icon, item.customIcon));
      const label = doc.createElement("span");
      label.className = "rst-slash-label";
      label.textContent = item.label;
      opt.append(icon, label);
      this.dom.appendChild(opt);
    });
  }

  private position(): void {
    const s = slashKey.getState(this.view.state);
    if (this.dom.hidden || !s?.active) return;
    const box = rangeBox(this.view, s.from);
    if (!box) return;
    const dir = directionAt(this.view.state, s.from, this.ctx.getOptions().dir);
    placeFloating(this.dom, box, { side: "bottom", align: "start", dir, boundary: boundaryFor(this.view) });
  }

  destroy(): void {
    for (const d of this.dispose) d();
    this.dom.remove();
  }
}

export function createSlashMenuPlugin(ctx: WysiwygPluginContext, runtime: UxRuntime): Plugin<SlashState> {
  let current: SlashMenuView | null = null;
  const move = (view: EditorView, delta: number): boolean => {
    const s = slashKey.getState(view.state)!;
    const n = current?.items.length ?? 0;
    if (!n) return true;
    const index = (((s.index + delta) % n) + n) % n;
    view.dispatch(view.state.tr.setMeta(slashKey, { index }));
    return true;
  };
  return new Plugin<SlashState>({
    key: slashKey,
    state: {
      init: () => INACTIVE,
      apply: (tr, prev, _old, next) => nextState(tr, prev, next, ctx),
    },
    view(view) {
      const v = new SlashMenuView(view, ctx, runtime);
      current = v;
      return {
        update: (u) => v.update(u),
        destroy: () => {
          v.destroy();
          if (current === v) current = null;
        },
      };
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== "/" || !ctx.getOptions().chrome.slashMenu || !editable(view, ctx)) return false;
        const state = view.state;
        const $from = state.doc.resolve(from);
        if (!$from.parent.inlineContent || inCodeContext(state, from)) return false;
        const before = charBefore(state, from);
        if (before && !/\s/u.test(before)) return false;
        view.dispatch(state.tr.insertText("/", from, to).setMeta(slashKey, { open: from }));
        return true;
      },
      handleKeyDown(view, event) {
        const s = slashKey.getState(view.state);
        if (!s?.active) return false;
        if (event.isComposing) return false;
        switch (event.key) {
          case "ArrowDown":
            return move(view, 1);
          case "ArrowUp":
            return move(view, -1);
          case "Enter":
          case "Tab": {
            const items = current?.items ?? [];
            const item = items.length ? items[((s.index % items.length) + items.length) % items.length] : undefined;
            if (!item) {
              view.dispatch(view.state.tr.setMeta(slashKey, { close: true }));
              return event.key === "Tab";
            }
            executeSlashItem(view, item, runtime);
            return true;
          }
          case "Escape":
            view.dispatch(view.state.tr.setMeta(slashKey, { close: true }));
            return true;
          default:
            return false;
        }
      },
      attributes(state): Record<string, string> {
        const s = slashKey.getState(state);
        if (!s?.active || !current) return {};
        const n = slashItemsFor(ctx, state).length;
        const attrs: Record<string, string> = { "aria-controls": current.id, "aria-expanded": "true", "aria-haspopup": "listbox" };
        if (n) attrs["aria-activedescendant"] = current.optionId(((s.index % n) + n) % n);
        return attrs;
      },
    },
  });
}
