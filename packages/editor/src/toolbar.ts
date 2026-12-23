import {
  COMMAND_KEYS,
  HEADING_KEY_PREFIX,
  localize,
  type CommandId,
  type EditorMode,
  type LayoutConfig,
  type ResolvedEditorOptions,
  type SelectionInfo,
  type ToolbarItemSpec,
} from "@raasta/core";
import { directionIconPath } from "@raasta/wysiwyg";
import { formatShortcut, h, icon } from "./dom.js";
import { directionIcon, FLIP_IN_RTL, ICONS } from "./icons.js";
import { openMenu, type MenuEntry, type OpenMenu } from "./menu.js";

/** Layout options that only change how the document looks. */
export type ViewLayout = Partial<Pick<LayoutConfig, "zoom" | "lineSpacing" | "fontFamily" | "codeFontFamily">>;

const LINE_SPACINGS = [["compact", 0.8], ["normal", 1], ["relaxed", 1.2]] as const;

export interface ToolbarHost {
  doc: Document;
  layer: HTMLElement;
  t(key: string, params?: Record<string, string | number>): string;
  options(): ResolvedEditorOptions;
  getMode(): EditorMode;
  setMode(mode: EditorMode): void;
  setLineNumberPosition(position: ResolvedEditorOptions["layout"]["lineNumberPosition"]): void;
  setView(layout: ViewLayout): void;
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

/** Absorbs floating-point noise only; any real overshoot would clip the last visible item. */
const FIT_EPSILON = 0.01;

/**
 * How many leading items fit. `widths` are margin-box widths; `gap` is inserted between
 * neighbours. `moreWidth` is the full cost of showing the "More" button (including its gap)
 * and is only reserved when something actually overflows.
 */
export function computeOverflow(widths: number[], available: number, moreWidth: number, gap = 0): number {
  let total = 0;
  widths.forEach((w, i) => (total += w + (i ? gap : 0)));
  if (total <= available + FIT_EPSILON) return widths.length;
  let used = moreWidth;
  let n = 0;
  for (const w of widths) {
    const next = used + w + (n ? gap : 0);
    if (next > available + FIT_EPSILON) break;
    used = next;
    n++;
  }
  return n;
}

export interface ToolbarMeasurement {
  widths: number[];
  available: number;
  more: number;
  gap?: number;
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
  private ro: ResizeObserver | null = null;
  private lastState: ToolbarState | null = null;
  private lastFocused: HTMLElement | null = null;
  /** Test hook: replaces DOM measurement. */
  measure: (() => ToolbarMeasurement | null) | null = null;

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
      // Fonts, badges, active styles and container queries resize items and the pinned end
      // controls without resizing the toolbar itself. Folded items keep their size (see CSS),
      // so folding never feeds back into this observer.
      for (const target of this.observedTargets()) this.ro.observe(target, { box: "border-box" });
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
          "aria-label": t(`mode.${m}`),
          title: t(`mode.${m}`),
          tabindex: -1,
        },
        icon(doc, ICONS[`mode-${m}`]),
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

  private viewEntries(): MenuEntry[] {
    const { t } = this.host;
    const layout = () => this.host.options().layout;
    const { locale } = this.host.options();
    const percent = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : locale, { style: "percent" });
    const step = (by: number) => Math.round(layout().zoom * 10 + by) / 10;
    return [
      {
        group: t("view.zoom"),
        items: [
          {
            label: t("view.zoomOut"),
            attrs: { "data-view": "zoom-out" },
            state: () => ({ text: "−", disabled: layout().zoom <= 0.5 }),
            run: () => this.host.setView({ zoom: step(-1) }),
          },
          {
            label: t("view.zoomReset"),
            attrs: { "data-view": "zoom-reset" },
            state: () => ({ text: percent.format(layout().zoom) }),
            run: () => this.host.setView({ zoom: 1 }),
          },
          {
            label: t("view.zoomIn"),
            attrs: { "data-view": "zoom-in" },
            state: () => ({ text: "+", disabled: layout().zoom >= 2 }),
            run: () => this.host.setView({ zoom: step(1) }),
          },
        ],
      },
      {
        group: t("view.lineSpacing"),
        items: LINE_SPACINGS.map(([name, lineSpacing]) => ({
          label: t(`view.lineSpacing.${name}`),
          attrs: { "data-view": `spacing-${name}` },
          state: () => ({ text: t(`view.lineSpacing.${name}`), pressed: layout().lineSpacing === lineSpacing }),
          run: () => this.host.setView({ lineSpacing }),
        })),
      },
    ];
  }

  sourceOptionEntries(): MenuEntry[] {
    const view = this.viewEntries();
    if (this.host.getMode() === "wysiwyg") return view;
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
    return [...view, { separator: true }, ...entries];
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

  refreshMenu() {
    this.menu?.refresh();
  }

  closeMenu() {
    this.menu?.close(false);
    this.menu = null;
  }

  /** Elements whose size changes require a new fit. */
  private observedTargets(): HTMLElement[] {
    const out = [this.el, this.sourceOptionsBtn, ...this.items.map((it) => it.el)];
    if (this.modeSwitch) out.push(this.modeSwitch);
    return out;
  }

  private focusables(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const el of this.el.querySelectorAll<HTMLElement>("button")) {
      if (el.hidden || (el as HTMLButtonElement).disabled || el.dataset.overflowed === "true") continue;
      out.push(el);
    }
    return out;
  }

  /** Keeps exactly one reachable tab stop after state or overflow changes. */
  private syncTabStops() {
    const f = this.focusables();
    const stop = this.lastFocused && f.includes(this.lastFocused) ? this.lastFocused : f[0];
    for (const b of this.el.querySelectorAll<HTMLElement>("button")) {
      const ti = b === stop ? 0 : -1;
      if (b.tabIndex !== ti) b.tabIndex = ti;
    }
  }

  private onFocusIn(e: FocusEvent) {
    const target = e.target as HTMLElement;
    if (!target.matches("button")) return;
    this.lastFocused = target;
    for (const b of this.el.querySelectorAll<HTMLElement>("button")) b.tabIndex = b === target ? 0 : -1;
  }

  private onKey(e: KeyboardEvent) {
    const list = this.focusables();
    const i = list.indexOf(e.target as HTMLElement);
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
        if (btn.dataset.fs !== String(state.fullscreen)) {
          const ic = icon(this.host.doc, state.fullscreen ? ICONS.exitFullscreen : ICONS.fullscreen);
          if (ic) btn.querySelector("svg")?.replaceWith(ic);
          btn.dataset.fs = String(state.fullscreen);
        }
      }
    }
    if (state.mode === "wysiwyg" && this.menu?.el.querySelector('[data-command="toggleLineNumbers"]')) this.closeMenu();
    if (this.modeSwitch)
      for (const b of this.modeSwitch.querySelectorAll<HTMLElement>("button[data-mode]"))
        b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
    this.syncTabStops();
  }

  /** Folds trailing items into the "More" menu so the toolbar stays one row. */
  layout() {
    if (this.host.options().layout.toolbarOverflow !== "menu") return;
    const m = this.measure ? this.measure() : this.measureDom();
    if (!m) return;
    const n = computeOverflow(m.widths, m.available, m.more, m.gap);
    this.applyVisible(n);
  }

  private measureDom(): ToolbarMeasurement | null {
    if (!this.el.clientWidth) return null;
    const marginBox = (el: HTMLElement) => {
      const style = getComputedStyle(el);
      return el.getBoundingClientRect().width + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
    };
    const gap = parseFloat(getComputedStyle(this.itemsEl).columnGap) || 0;
    const widths = this.items.map(({ el }) => marginBox(el));
    const endGap = parseFloat(getComputedStyle(this.endEl).columnGap) || 0;
    let available = this.itemsEl.getBoundingClientRect().width;
    if (!this.moreBtn.hidden) available += marginBox(this.moreBtn) + endGap;
    if (computeOverflow(widths, available, 0, gap) === widths.length) return { widths, available, more: 0, gap };

    // Measure the real button only when it is needed, including the gap to pinned controls.
    if (this.moreBtn.hidden) this.moreBtn.hidden = false;
    return { widths, available, more: marginBox(this.moreBtn) + endGap, gap };
  }

  private applyVisible(n: number) {
    let visible = Math.min(n, this.items.length);
    while (visible > 0 && this.items[visible - 1]!.separator) visible--;
    const from = visible >= this.items.length ? Infinity : visible;
    const previous = this.hiddenFrom;
    const active = (this.el.getRootNode() as Document | ShadowRoot).activeElement;
    const staleMenu = previous !== from && this.menu?.el.dataset.menu === "overflow";
    const restore = (active === this.moreBtn && from === Infinity)
      || (staleMenu && this.menu?.el.contains(active))
      || this.items.some((it, i) => i >= visible && active === it.el);
    if (staleMenu) this.closeMenu();
    this.items.forEach((it, i) => {
      const hide = i >= visible && from !== Infinity;
      if (hide && !it.el.dataset.overflowed) it.el.dataset.overflowed = "true";
      if (!hide && it.el.dataset.overflowed) delete it.el.dataset.overflowed;
    });
    this.hiddenFrom = from;
    this.moreBtn.hidden = from === Infinity;
    this.el.dataset.overflowing = String(from !== Infinity);
    this.syncTabStops();
    if (restore) {
      const revealed = this.items.slice(previous).find(({ separator, el }) => !separator && !el.matches(":disabled"));
      const target = this.moreBtn.hidden ? revealed?.el ?? this.focusables()[0] : this.moreBtn;
      target?.focus({ preventScroll: true });
    }
  }

  /** Re-measure after fonts/locale changes. */
  invalidate() {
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
