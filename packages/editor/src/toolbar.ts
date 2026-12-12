import {
  COMMAND_KEYS,
  HEADING_KEY_PREFIX,
  localize,
  type CommandId,
  type EditorMode,
  type ResolvedEditorOptions,
  type SelectionInfo,
  type ToolbarItemSpec,
} from "@raasta/core";
import { directionIconPath } from "@raasta/wysiwyg";
import { formatShortcut, h, icon } from "./dom.js";
import { directionIcon, FLIP_IN_RTL, ICONS } from "./icons.js";
import { openMenu, type MenuEntry, type OpenMenu } from "./menu.js";

export interface ToolbarHost {
  doc: Document;
  layer: HTMLElement;
  t(key: string, params?: Record<string, string | number>): string;
  options(): ResolvedEditorOptions;
  getMode(): EditorMode;
  setMode(mode: EditorMode): void;
  setLineNumberPosition(position: ResolvedEditorOptions["layout"]["lineNumberPosition"]): void;
  /** Runs a built-in command or chrome action; `anchor` positions dialogs/menus. */
  run(id: string, anchor?: HTMLElement): void;
  runHeading(level: 0 | 1 | 2 | 3 | 4 | 5 | 6): void;
  extensionItem(id: string): ToolbarItemSpec | undefined;
}

export interface ToolbarState {
  selection: SelectionInfo | null;
  can(id: string): boolean;
  active(id: string): boolean;
  mode: EditorMode;
  fullscreen: boolean;
  readOnly: boolean;
}

/** Ids handled by the shell itself rather than the engine. */
const CHROME_IDS = new Set(["mode", "fullscreen", "help"]);
const ALWAYS_ENABLED = new Set([
  "mode",
  "fullscreen",
  "help",
  "toggleInvisibles",
  "toggleLineNumbers",
  "toggleActiveLine",
  "toggleWordWrap",
  "toggleMonospace",
]);
const SOURCE_OPTION_COMMANDS: CommandId[] = [
  "toggleLineNumbers",
  "toggleActiveLine",
  "toggleWordWrap",
  "toggleMonospace",
  "toggleInvisibles",
];
const EMPTY_ICON = '<svg viewBox="0 0 20 20" width="20" height="20" fill="none"></svg>';

/**
 * How many leading items fit. Widths include each item's gap. The "More" button is only
 * reserved when something actually overflows.
 */
export function computeOverflow(widths: number[], available: number, moreWidth: number): number {
  let total = 0;
  for (const w of widths) total += w;
  if (total <= available + 0.5) return widths.length;
  let used = moreWidth;
  let n = 0;
  for (const w of widths) {
    if (used + w > available + 0.5) break;
    used += w;
    n++;
  }
  return n;
}

export function shortcutFor(id: string): string | undefined {
  const keys = COMMAND_KEYS[id as CommandId];
  if (keys?.[0]) return formatShortcut(keys[0]);
  if (id === "fullscreen") return undefined;
  if (id === "help") return formatShortcut("Mod-Shift-/");
  return undefined;
}

interface Item {
  id: string;
  el: HTMLElement;
  separator: boolean;
}

export class Toolbar {
  readonly el: HTMLElement;
  private items: Item[] = [];
  private itemsEl: HTMLElement;
  private endEl: HTMLElement;
  private moreBtn: HTMLButtonElement;
  private sourceOptionsBtn: HTMLButtonElement;
  private modeSwitch: HTMLElement | null = null;
  private menu: OpenMenu | null = null;
  private hiddenFrom = Infinity;
  private widths: number[] | null = null;
  private ro: ResizeObserver | null = null;
  private lastState: ToolbarState | null = null;
  private lastFocused: HTMLElement | null = null;
  /** Test hook: replaces DOM measurement. */
  measure: (() => { widths: number[]; available: number; more: number } | null) | null = null;

  constructor(private host: ToolbarHost) {
    const { doc, t } = host;
    const o = host.options();
    this.el = h(doc, "div", {
      class: "rst-toolbar",
      role: "toolbar",
      "aria-label": t("toolbar.label"),
      "aria-orientation": "horizontal",
      "data-variant": o.chrome.toolbarVariant,
      "data-overflow": o.layout.toolbarOverflow,
    });
    this.itemsEl = h(doc, "div", { class: "rst-toolbar-items" });
    this.endEl = h(doc, "div", { class: "rst-toolbar-end" });
    this.moreBtn = h(
      doc,
      "button",
      {
        type: "button",
        class: "rst-toolbar-btn rst-toolbar-more",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        "aria-label": t("toolbar.more"),
        title: t("toolbar.more"),
        tabindex: -1,
        hidden: true,
      },
      icon(doc, ICONS.more),
    );
    this.moreBtn.addEventListener("mousedown", (e) => e.preventDefault());
    this.moreBtn.addEventListener("click", () => this.toggleOverflowMenu());
    this.sourceOptionsBtn = h(
      doc,
      "button",
      {
        type: "button",
        class: "rst-toolbar-btn rst-toolbar-dropdown rst-source-options-btn",
        "data-command": "sourceOptions",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        "aria-label": t("toolbar.sourceOptions"),
        title: t("toolbar.sourceOptions"),
        tabindex: -1,
        hidden: !(host.getMode() === "source" || host.getMode() === "split"),
      },
      icon(doc, ICONS.sourceOptions),
      icon(doc, ICONS.chevronDown),
    );
    this.sourceOptionsBtn.addEventListener("mousedown", (e) => e.preventDefault());
    this.sourceOptionsBtn.addEventListener("click", () => this.toggleSourceOptionsMenu());
    this.el.append(this.itemsEl, this.endEl);
    this.endEl.append(this.moreBtn, this.sourceOptionsBtn);
    this.build();
    this.el.addEventListener("keydown", (e) => this.onKey(e));
    this.el.addEventListener("focusin", (e) => this.onFocusIn(e));
    if (o.layout.toolbarOverflow === "menu" && typeof ResizeObserver === "function") {
      this.ro = new ResizeObserver(() => this.layout());
      this.ro.observe(this.el);
    }
  }

  private build() {
    const { doc, t } = this.host;
    const o = this.host.options();
    const ids = Array.isArray(o.chrome.toolbar) ? o.chrome.toolbar : [];
    let hasMode = false;
    for (const id of ids) {
      if (id === "|") {
        this.items.push({ id, separator: true, el: h(doc, "span", { class: "rst-toolbar-sep", role: "separator", "aria-orientation": "vertical" }) });
        continue;
      }
      if (id === "mode") {
        hasMode = true;
        continue;
      }
      if (id === "sourceOptions") continue;
      const btn = this.button(id);
      if (btn) this.items.push({ id, el: btn, separator: false });
    }
    // Leading/trailing/double separators can appear after unknown items were skipped.
    this.items = this.items.filter(
      (it, i, all) => !it.separator || (i > 0 && i < all.length - 1 && !all[i - 1]!.separator),
    );
    for (const it of this.items) this.itemsEl.append(it.el);
    // The mode switcher is pinned at the end so it never folds into the overflow menu.
    if (o.chrome.modeSwitcher && (hasMode || !ids.includes("mode"))) {
      this.modeSwitch = this.buildModeSwitch(o.chrome.modeSwitcher);
      this.endEl.append(this.modeSwitch);
    }
    const first = this.focusables()[0];
    if (first) first.tabIndex = 0;
    void t;
  }

  buildModeSwitch(modes: EditorMode[]): HTMLElement {
    const { doc, t } = this.host;
    const group = h(doc, "div", { class: "rst-mode-switch", role: "group", "aria-label": t("mode.switch") });
    for (const m of modes) {
      const b = h(
        doc,
        "button",
        {
          type: "button",
          class: "rst-mode-btn",
          "data-mode": m,
          "aria-pressed": String(m === this.host.getMode()),
          title: t(`mode.${m}`),
          tabindex: -1,
        },
        icon(doc, ICONS[`mode-${m}`]),
        h(doc, "span", { class: "rst-mode-label" }, t(`mode.${m}`)),
      );
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => this.host.setMode(m));
      group.append(b);
    }
    return group;
  }

  private labelFor(id: string): string {
    const ext = this.host.extensionItem(id);
    if (ext) return localize(ext.label, this.host.options().locale);
    return this.host.t(`cmd.${id}`);
  }

  private button(id: string): HTMLButtonElement | null {
    const { doc } = this.host;
    const ext = this.host.extensionItem(id);
    const known = ext || CHROME_IDS.has(id) || `cmd.${id}` in this.host.options().messages;
    if (!known) return null;
    const label = this.labelFor(id);
    const shortcut = ext?.shortcut ?? shortcutFor(id);
    const isHeading = id === "heading";
    const isToggleDir = id === "toggleDir";
    const initialDir = this.host.options().dir;
    const btn = h(
      doc,
      "button",
      {
        type: "button",
        class: isHeading ? "rst-toolbar-btn rst-toolbar-dropdown" : "rst-toolbar-btn",
        "data-command": id,
        "data-dir": isToggleDir ? initialDir : undefined,
        "data-dir-override": isToggleDir ? "auto" : undefined,
        "aria-label": label,
        title: shortcut ? `${label} (${shortcut})` : label,
        "aria-pressed": isHeading || id === "help" ? undefined : "false",
        "aria-haspopup": isHeading ? "menu" : id === "image" || id === "component" || id === "help" ? "dialog" : undefined,
        "aria-expanded": isHeading ? "false" : undefined,
        tabindex: -1,
      },
      icon(doc, ext?.icon ?? (isToggleDir ? directionIcon(initialDir) : ICONS[id]) ?? ICONS.component, FLIP_IN_RTL.has(id)),
      isHeading ? icon(doc, ICONS.chevronDown) : null,
      isToggleDir ? h(doc, "span", { class: "rst-dir-badge", dir: "ltr" }, initialDir.toUpperCase()) : null,
    );
    // Keep the engine's selection: toolbar clicks must not steal focus from the editing surface.
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => this.activate(id, btn));
    return btn;
  }

  private activate(id: string, anchor: HTMLElement) {
    if (id === "heading") {
      this.openHeadingMenu(anchor);
      return;
    }
    this.host.run(id, anchor);
  }

  headingEntries(): MenuEntry[] {
    const { t } = this.host;
    const level = Number(this.lastState?.selection?.active.heading ?? 0);
    const entries: MenuEntry[] = [
      {
        label: t("cmd.paragraph"),
        icon: ICONS.paragraph,
        attrs: { "data-command": "paragraph" },
        pressed: !level,
        shortcut: shortcutFor("paragraph"),
        run: () => this.host.runHeading(0),
      },
    ];
    for (const l of [1, 2, 3, 4, 5, 6] as const)
      entries.push({
        label: t(`cmd.heading${l}`),
        attrs: { "data-command": "heading", "data-level": String(l), class: `rst-menu-item rst-menu-h${l}` },
        pressed: level === l,
        shortcut: formatShortcut(`${HEADING_KEY_PREFIX}${l}`),
        run: () => this.host.runHeading(l),
      });
    return entries;
  }

  private openHeadingMenu(anchor: HTMLElement) {
    this.closeMenu();
    this.menu = openMenu(this.host.layer, anchor, "heading", this.headingEntries(), {
      rtl: this.host.options().uiDir === "rtl",
      label: this.host.t("cmd.heading"),
      onClose: () => (this.menu = null),
    });
  }

  sourceOptionEntries(): MenuEntry[] {
    const st = this.lastState;
    const entries: MenuEntry[] = SOURCE_OPTION_COMMANDS.map((id) => {
      const pressed = st ? st.active(id) : false;
      return {
        label: this.labelFor(id),
        icon: pressed ? ICONS.check : EMPTY_ICON,
        shortcut: shortcutFor(id),
        attrs: { "data-command": id },
        pressed,
        disabled: st ? !st.can(id) : false,
        run: () => this.host.run(id, this.sourceOptionsBtn),
      };
    });
    entries.push({ separator: true });
    for (const position of ["auto", "left", "right"] as const) {
      const pressed = this.host.options().layout.lineNumberPosition === position;
      entries.push({
        label: this.host.t("toolbar.lineNumbers." + position),
        icon: pressed ? ICONS.check : EMPTY_ICON,
        attrs: { "data-line-number-position": position },
        pressed,
        run: () => this.host.setLineNumberPosition(position),
      });
    }
    return entries;
  }

  private toggleSourceOptionsMenu() {
    if (this.menu?.el.dataset.menu === "source-options") {
      this.closeMenu();
      return;
    }
    this.closeMenu();
    this.menu = openMenu(this.host.layer, this.sourceOptionsBtn, "source-options", this.sourceOptionEntries(), {
      rtl: this.host.options().uiDir === "rtl",
      label: this.host.t("toolbar.sourceOptions"),
      onClose: () => (this.menu = null),
    });
  }

  private toggleOverflowMenu() {
    if (this.menu?.el.dataset.menu === "overflow") {
      this.closeMenu();
      return;
    }
    this.closeMenu();
    const entries: MenuEntry[] = [];
    const st = this.lastState;
    for (const it of this.items.slice(this.hiddenFrom)) {
      if (it.separator) {
        entries.push({ separator: true });
        continue;
      }
      const id = it.id;
      const direction = id === "toggleDir";
      const label = direction ? it.el.getAttribute("aria-label") : null;
      const itemIcon = direction
        ? directionIcon(st?.selection?.dir ?? this.host.options().dir, st?.selection?.dirOverride)
        : ICONS[id];
      entries.push({
        label: label ?? this.labelFor(id),
        icon: this.host.extensionItem(id)?.icon ?? itemIcon ?? ICONS.component,
        flipIcon: FLIP_IN_RTL.has(id),
        shortcut: shortcutFor(id),
        attrs: { "data-command": id },
        pressed: id === "heading" || id === "help" ? undefined : st ? st.active(id) : undefined,
        disabled: st ? !st.can(id) : false,
        run: () => (id === "heading" ? this.openHeadingMenu(this.moreBtn) : this.host.run(id, this.moreBtn)),
      });
    }
    this.menu = openMenu(this.host.layer, this.moreBtn, "overflow", entries, {
      rtl: this.host.options().uiDir === "rtl",
      label: this.host.t("toolbar.more"),
      onClose: () => (this.menu = null),
    });
  }

  closeMenu() {
    this.menu?.close(false);
    this.menu = null;
  }

  private focusables(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const el of this.el.querySelectorAll<HTMLElement>("button")) {
      if (el.hidden || (el as HTMLButtonElement).disabled) continue;
      out.push(el);
    }
    return out;
  }

  private onFocusIn(e: FocusEvent) {
    const target = e.target as HTMLElement;
    if (!target.matches("button")) return;
    this.lastFocused = target;
    for (const b of this.el.querySelectorAll<HTMLElement>("button")) b.tabIndex = b === target ? 0 : -1;
  }

  private onKey(e: KeyboardEvent) {
    const list = this.focusables();
    const i = list.indexOf(this.host.doc.activeElement as HTMLElement);
    if (i < 0) return;
    const rtl = getDir(this.el) === "rtl";
    let next: HTMLElement | undefined;
    if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = list[(i + 1) % list.length];
    else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = list[(i - 1 + list.length) % list.length];
    else if (e.key === "Home") next = list[0];
    else if (e.key === "End") next = list[list.length - 1];
    else if (e.key === "ArrowDown" && (list[i]!.getAttribute("aria-haspopup") === "menu")) {
      e.preventDefault();
      list[i]!.click();
      return;
    }
    if (next) {
      e.preventDefault();
      for (const b of list) b.tabIndex = b === next ? 0 : -1;
      this.lastFocused = next;
      next.focus();
    }
  }

  update(state: ToolbarState) {
    this.lastState = state;
    for (const it of this.items) {
      if (it.separator) continue;
      const btn = it.el as HTMLButtonElement;
      const id = it.id;
      const disabled = (state.readOnly && !ALWAYS_ENABLED.has(id)) || !state.can(id);
      if (btn.disabled !== disabled) btn.disabled = disabled;
      if (id === "heading") {
        const lvl = Number(state.selection?.active.heading ?? 0);
        btn.dataset.level = String(lvl);
        btn.classList.toggle("rst-active", lvl > 0);
        continue;
      }
      if (id === "toggleDir") {
        const { t } = this.host;
        const effectiveDir = state.selection?.dir ?? this.host.options().dir;
        const override = state.selection?.dirOverride ?? "auto";
        const forced = override !== "auto";
        if ((btn.dataset.dir !== effectiveDir || btn.dataset.dirOverride !== override) && !this.host.extensionItem(id)?.icon) {
          btn.querySelector("path")?.setAttribute("d", directionIconPath(effectiveDir, override));
        }
        btn.dataset.dir = effectiveDir;
        btn.dataset.dirOverride = override;
        btn.setAttribute("aria-pressed", String(forced));
        const badge = btn.querySelector<HTMLElement>(".rst-dir-badge");
        const badgeText = (forced ? override : effectiveDir).toUpperCase();
        if (badge && badge.textContent !== badgeText) badge.textContent = badgeText;
        const label = this.labelFor(id);
        const shortcut = shortcutFor(id);
        const stateText =
          override === "rtl"
            ? t("dir.forceRtl")
            : override === "ltr"
              ? t("dir.forceLtr")
              : `${t(`dir.${effectiveDir}`)} (${t("dir.auto")})`;
        btn.setAttribute("aria-label", `${label} — ${stateText}`);
        btn.title = `${label} — ${stateText}${shortcut ? ` (${shortcut})` : ""}`;
        continue;
      }
      if (btn.hasAttribute("aria-pressed")) {
        const pressed = id === "fullscreen" ? state.fullscreen : state.active(id);
        btn.setAttribute("aria-pressed", String(pressed));
      }
      if (id === "fullscreen") {
        const ic = icon(this.host.doc, state.fullscreen ? ICONS.exitFullscreen : ICONS.fullscreen);
        const old = btn.querySelector("svg");
        if (ic && old && btn.dataset.fs !== String(state.fullscreen)) old.replaceWith(ic);
        btn.dataset.fs = String(state.fullscreen);
      }
    }
    const showSourceOptions = state.mode === "source" || state.mode === "split";
    if (this.sourceOptionsBtn.hidden !== !showSourceOptions) {
      this.sourceOptionsBtn.hidden = !showSourceOptions;
    }
    if (!showSourceOptions && this.menu?.el.dataset.menu === "source-options") {
      this.closeMenu();
    }
    if (this.modeSwitch)
      for (const b of this.modeSwitch.querySelectorAll<HTMLElement>("button[data-mode]"))
        b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
    const f = this.focusables();
    const stop = this.lastFocused && f.includes(this.lastFocused) ? this.lastFocused : f[0];
    for (const b of this.el.querySelectorAll<HTMLElement>("button")) {
      const ti = b === stop ? 0 : -1;
      if (b.tabIndex !== ti) b.tabIndex = ti;
    }
  }

  /** Folds trailing items into the "More" menu so the toolbar stays one row. */
  layout() {
    if (this.host.options().layout.toolbarOverflow !== "menu") return;
    const m = this.measure ? this.measure() : this.measureDom();
    if (!m) return;
    const n = computeOverflow(m.widths, m.available, m.more);
    this.applyVisible(n);
  }

  private measureDom(): { widths: number[]; available: number; more: number } | null {
    const total = this.el.clientWidth;
    if (!total) return null;
    if (!this.widths) {
      const prev = this.hiddenFrom;
      this.applyVisible(Infinity);
      const gap = parseFloat(getComputedStyle(this.itemsEl).columnGap) || 0;
      const widths = this.items.map((it) => it.el.getBoundingClientRect().width + gap);
      if (widths.some((w) => w > gap)) this.widths = widths;
      this.applyVisible(prev);
      if (!this.widths) return null;
    }
    const cs = getComputedStyle(this.el);
    const pad = (parseFloat(cs.paddingInlineStart) || 0) + (parseFloat(cs.paddingInlineEnd) || 0);
    const gapEnd = parseFloat(cs.columnGap) || 0;
    const moreHidden = this.moreBtn.hidden;
    this.moreBtn.hidden = true;
    const endWidth = this.endEl.getBoundingClientRect().width;
    this.moreBtn.hidden = moreHidden;
    const more = (this.moreBtn.getBoundingClientRect().width || 34) + 4;
    return { widths: this.widths, available: total - pad - endWidth - gapEnd, more };
  }

  private applyVisible(n: number) {
    let visible = Math.min(n, this.items.length);
    while (visible > 0 && this.items[visible - 1]!.separator) visible--;
    const from = visible >= this.items.length ? Infinity : visible;
    this.items.forEach((it, i) => {
      const hide = i >= visible && from !== Infinity;
      if (it.el.hidden !== hide) it.el.hidden = hide;
    });
    this.hiddenFrom = from;
    this.moreBtn.hidden = from === Infinity;
    this.el.dataset.overflowing = String(from !== Infinity);
    if (from === Infinity && this.menu?.el.dataset.menu === "overflow") this.closeMenu();
  }

  /** Re-measure after fonts/locale changes. */
  invalidate() {
    this.widths = null;
    this.layout();
  }

  hiddenCount(): number {
    return this.hiddenFrom === Infinity ? 0 : this.items.slice(this.hiddenFrom).filter((i) => !i.separator).length;
  }

  destroy() {
    this.closeMenu();
    this.ro?.disconnect();
    this.el.remove();
  }
}

function getDir(el: HTMLElement): string {
  return el.closest("[dir]")?.getAttribute("dir") ?? "ltr";
}
