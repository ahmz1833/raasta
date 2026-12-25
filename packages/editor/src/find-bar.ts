import { MAX_FIND_MATCHES, type EngineFind, type FindQuery } from "@raasta/core";
import { formatShortcut, h, icon, isMac, matchKey, schedule } from "./dom.js";
import { ICONS } from "./icons.js";

export interface FindBarContext {
  doc: Document;
  t(key: string, params?: Record<string, string | number>): string;
  locale(): string;
  readOnly(): boolean;
  /** Holds the text of the active engine. */
  host: HTMLElement;
  /** Search of the engine that is active now. */
  find(): EngineFind | undefined;
  /** Closed by the user, who goes back to the text. */
  onClose(): void;
}

type Toggle = "matchCase" | "wholeWord" | "regexp";

const TOGGLES: Array<{ id: Toggle; glyph: string; key: string }> = [
  { id: "matchCase", glyph: "Aa", key: "c" },
  { id: "wholeWord", glyph: "ab", key: "w" },
  { id: "regexp", glyph: ".*", key: "r" },
];

export const FIND_KEY = "Mod-f";
export const NEXT_KEYS = ["F3", "Mod-g"];
export const PREVIOUS_KEYS = ["Shift-F3", "Mod-Shift-g"];
/** Cmd+H hides the application on macOS. */
export const replaceKey = () => (isMac() ? "Mod-Alt-f" : "Mod-h");
const toggleKey = (key: string) => (isMac() ? `Mod-Alt-${key}` : `Alt-${key}`);
const REPLACE_ALL_KEY = "Mod-Alt-Enter";

/** One find and replace box for every mode; the active engine does the searching. */
export class FindBar {
  /** Has no height of its own, so that opening the box does not move the text. */
  readonly el: HTMLElement;
  private readonly box: HTMLElement;
  private readonly findInput: HTMLInputElement;
  private readonly replaceInput: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly expander: HTMLButtonElement;
  private readonly toggles = new Map<Toggle, HTMLButtonElement>();
  /** Message key and shortcut of each control, applied again when the language changes. */
  private readonly labels: Array<[HTMLElement, string, string?]> = [];
  private readonly query: FindQuery = { text: "", replace: "", matchCase: false, wholeWord: false, regexp: false };
  private replacing = false;
  private isOpen = false;

  constructor(private readonly ctx: FindBarContext) {
    const { doc } = ctx;
    this.findInput = this.input("find.find", "text");
    this.replaceInput = this.input("find.replace", "replace");
    this.count = h(doc, "span", { class: "rst-find-count", role: "status" });
    this.expander = this.button("find.toggleReplace", icon(doc, ICONS.chevronRight, true), () => {
      this.setReplacing(!this.replacing);
      (this.replacing ? this.replaceInput : this.findInput).focus();
    });
    this.expander.classList.add("rst-find-expander");
    for (const { id, glyph, key } of TOGGLES) {
      const toggle = this.button(
        `find.${id}`,
        h(doc, "span", { dir: "ltr" }, glyph),
        () => this.toggle(id),
        toggleKey(key),
      );
      toggle.classList.add("rst-find-toggle");
      toggle.dataset.toggle = id;
      toggle.setAttribute("aria-pressed", "false");
      this.toggles.set(id, toggle);
    }
    const previous = this.button("find.previous", icon(doc, ICONS.arrowUp), () => this.move(-1), "Shift-Enter");
    const next = this.button("find.next", icon(doc, ICONS.arrowDown), () => this.move(1), "Enter");
    const close = this.button("close", icon(doc, ICONS.close), () => this.close(), "Escape");
    const one = this.button("find.replaceOne", icon(doc, ICONS.replaceOne, true), () => this.replace(), "Enter");
    const all = this.button(
      "find.replaceAll",
      icon(doc, ICONS.replaceAll, true),
      () => this.replaceAll(),
      REPLACE_ALL_KEY,
    );
    this.box = h(
      doc,
      "div",
      { class: "rst-find", role: "search" },
      this.expander,
      h(
        doc,
        "div",
        { class: "rst-find-row" },
        h(doc, "div", { class: "rst-find-field" }, this.findInput, ...this.toggles.values()),
        this.count,
        h(doc, "div", { class: "rst-find-actions" }, previous, next, close),
      ),
      h(
        doc,
        "div",
        { class: "rst-find-row rst-find-replace" },
        h(doc, "div", { class: "rst-find-field" }, this.replaceInput),
        h(doc, "div", { class: "rst-find-actions" }, one, all),
      ),
    );
    this.labels.push([this.box, "find.title"]);
    this.el = h(doc, "div", { class: "rst-find-dock" }, this.box);
    this.box.addEventListener("keydown", (e) => this.onKeyDown(e));
    this.sync();
  }

  get opened(): boolean {
    return this.isOpen;
  }

  private button(label: string, content: Node | null, run: () => void, shortcut?: string): HTMLButtonElement {
    const el = h(this.ctx.doc, "button", { type: "button", class: "rst-find-btn" }, content);
    el.addEventListener("click", run);
    this.labels.push([el, label, shortcut]);
    return el;
  }

  private input(label: string, field: "text" | "replace"): HTMLInputElement {
    const el = h(this.ctx.doc, "input", {
      type: "text",
      dir: "auto",
      autocomplete: "off",
      autocapitalize: "off",
      autocorrect: "off",
      spellcheck: "false",
    });
    el.addEventListener("input", () => {
      this.query[field] = el.value;
      this.search(field === "text");
    });
    this.labels.push([el, label]);
    return el;
  }

  /** Apply the current language and read-only state. */
  sync(): void {
    for (const [el, key, shortcut] of this.labels) {
      const label = this.ctx.t(key);
      el.setAttribute("aria-label", label);
      if (el instanceof HTMLInputElement) el.placeholder = label;
      else if (el !== this.box) el.title = shortcut ? `${label} (${formatShortcut(shortcut)})` : label;
    }
    this.setReplacing(this.replacing);
    this.update();
  }

  private setReplacing(on: boolean): void {
    this.replacing = on;
    const readOnly = this.ctx.readOnly();
    this.expander.hidden = readOnly;
    this.box.toggleAttribute("data-replace", on && !readOnly);
    this.expander.setAttribute("aria-expanded", String(on));
    this.makeRoom();
  }

  open(replace = false): void {
    const find = this.ctx.find();
    const selected = find?.selectedText();
    const inside = this.hasFocus();
    this.isOpen = true;
    this.el.hidden = false;
    if (replace) this.setReplacing(true);
    if (selected && !inside) {
      const text = this.query.regexp ? selected.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") : selected;
      this.query.text = this.findInput.value = text;
    }
    this.search(false);
    const input = replace && !this.ctx.readOnly() && this.query.text ? this.replaceInput : this.findInput;
    input.focus();
    input.select();
  }

  close(): void {
    if (!this.isOpen) return;
    this.hide();
    this.ctx.onClose();
  }

  hide(): void {
    this.isOpen = false;
    this.el.hidden = true;
    this.ctx.host.style.removeProperty("--rst-find-space");
    this.ctx.find()?.setQuery(null);
  }

  hasFocus(): boolean {
    return this.box.matches(":focus-within");
  }

  focus(): void {
    this.findInput.focus();
  }

  /** Send the query to the engine: after typing, or when another engine takes over. */
  search(move = false): void {
    if (!this.isOpen) return;
    const find = this.ctx.find();
    find?.setQuery({ ...this.query });
    if (move) find?.move(0);
    this.update();
    this.makeRoom();
  }

  /** At the top of the text there is nothing to scroll, so a match under the box is moved down instead. */
  private makeRoom(): void {
    schedule(() => {
      const match = this.isOpen && this.ctx.host.querySelector(".rst-find-current")?.getBoundingClientRect();
      if (!match) return;
      const box = this.box.getBoundingClientRect();
      if (match.top >= box.bottom || match.bottom <= box.top || match.left >= box.right || match.right <= box.left)
        return;
      this.ctx.host.style.setProperty("--rst-find-space", `${Math.ceil(box.height)}px`);
      // Has the engine measure its new layout.
      this.ctx.find()?.move(0);
    });
  }

  move(dir: -1 | 1): void {
    this.ctx.find()?.move(dir);
    this.update();
    this.makeRoom();
  }

  private replace(): void {
    this.ctx.find()?.replace();
    this.update();
    this.makeRoom();
  }

  private replaceAll(): void {
    this.ctx.find()?.replaceAll();
    this.update();
  }

  private toggle(id: Toggle): void {
    this.query[id] = !this.query[id];
    this.toggles.get(id)!.setAttribute("aria-pressed", String(this.query[id]));
    this.search(true);
  }

  /** Show how many matches there are now. */
  update(): void {
    if (!this.isOpen) return;
    const { total, current, valid } = this.ctx.find()?.getState() ?? { total: 0, current: 0, valid: true };
    const n = (value: number) => new Intl.NumberFormat(this.ctx.locale()).format(value);
    // The engines stop counting there.
    const all = total < MAX_FIND_MATCHES ? n(total) : `${n(total)}+`;
    const text = !this.query.text
      ? ""
      : !valid
        ? this.ctx.t("find.invalid")
        : !total
          ? this.ctx.t("find.none")
          : current
            ? this.ctx.t("find.count", { current: n(current), total: all })
            : this.ctx.t("find.total", { total: all });
    // Rewriting the same text would make a screen reader say it again.
    if (this.count.textContent !== text) this.count.textContent = text;
    this.count.toggleAttribute("data-empty", !!text && !total);
    this.findInput.setAttribute("aria-invalid", String(!valid));
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.isComposing) return;
    const run = this.action(e);
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }

  private action(e: KeyboardEvent): (() => void) | undefined {
    if (e.key === "Escape") return () => this.close();
    const toggle = TOGGLES.find(({ key }) => matchKey(e, toggleKey(key)));
    if (toggle) return () => this.toggle(toggle.id);
    if (matchKey(e, REPLACE_ALL_KEY)) return () => this.replaceAll();
    if (e.target === this.findInput && matchKey(e, "Enter")) return () => this.move(1);
    if (e.target === this.findInput && matchKey(e, "Shift-Enter")) return () => this.move(-1);
    if (e.target === this.replaceInput && matchKey(e, "Enter")) return () => this.replace();
    return undefined;
  }
}
