import { h, icon } from "./dom.js";

export interface MenuGroupItem {
  label: string;
  attrs: Record<string, string>;
  state(): { text: string; pressed?: boolean; disabled?: boolean };
  run(): void;
}

export type MenuEntry =
  | { separator: true }
  /** Buttons on one line that leave the menu open. */
  | { separator?: false; group: string; items: MenuGroupItem[] }
  | {
      separator?: false;
      label: string;
      icon?: string;
      flipIcon?: boolean;
      shortcut?: string;
      attrs?: Record<string, string>;
      pressed?: boolean;
      disabled?: boolean;
      run(): void;
    };

export interface OpenMenu {
  el: HTMLElement;
  close(restoreFocus?: boolean): void;
  /** Re-reads the state of grouped buttons. */
  refresh(): void;
}

/** Places a popup under `anchor`, aligned to its inline-start edge, clamped inside `layer`. */
export function positionPopup(popup: HTMLElement, anchor: HTMLElement, layer: HTMLElement, rtl: boolean): void {
  const a = anchor.getBoundingClientRect();
  const l = layer.getBoundingClientRect();
  const maxOffset = Math.max(0, l.width - popup.getBoundingClientRect().width);
  const start = rtl ? l.right - a.right : a.left - l.left;
  const offset = Math.min(maxOffset, Math.max(0, Math.round(start)));
  popup.style.top = `${Math.round(a.bottom - l.top + 4)}px`;
  popup.style.right = rtl ? `${offset}px` : "";
  popup.style.left = rtl ? "" : `${offset}px`;
}

/**
 * Accessible popup menu (`role=menu`) rendered in the editor's overlay layer.
 * Arrow keys move, Escape closes and returns focus to the anchor, outside clicks close.
 */
export function openMenu(
  layer: HTMLElement,
  anchor: HTMLElement,
  kind: string,
  entries: MenuEntry[],
  opts: { rtl: boolean; label?: string; onClose?: () => void },
): OpenMenu {
  const doc = layer.ownerDocument;
  const el = h(doc, "div", { class: "rst-menu", role: "menu", "data-menu": kind, "aria-label": opts.label });
  const buttons: HTMLButtonElement[] = [];
  const updaters: Array<() => void> = [];
  const refresh = () => updaters.forEach((update) => update());
  for (const entry of entries) {
    if (entry.separator) {
      if (el.lastElementChild && !el.lastElementChild.matches("[role=separator]"))
        el.append(h(doc, "div", { class: "rst-menu-sep", role: "separator" }));
      continue;
    }
    if ("group" in entry) {
      const row = h(doc, "div", { class: "rst-menu-row", role: "group", "aria-label": entry.group });
      row.append(h(doc, "span", { class: "rst-menu-label", "aria-hidden": "true" }, entry.group));
      for (const item of entry.items) {
        const btn = h(doc, "button", {
          type: "button", class: "rst-menu-item", role: "menuitem", tabindex: -1,
          "aria-label": item.label, title: item.label, ...item.attrs,
        });
        updaters.push(() => {
          const { text, pressed, disabled } = item.state();
          btn.textContent = text;
          if (pressed !== undefined) btn.setAttribute("aria-pressed", String(pressed));
          // A native `disabled` would drop the keyboard focus out of the menu.
          btn.setAttribute("aria-disabled", String(!!disabled));
        });
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
          if (item.state().disabled) return;
          item.run();
          refresh();
        });
        buttons.push(btn);
        row.append(btn);
      }
      el.append(row);
      continue;
    }
    const btn = h(
      doc,
      "button",
      {
        type: "button",
        class: "rst-menu-item",
        role: "menuitem",
        tabindex: -1,
        "aria-pressed": entry.pressed === undefined ? undefined : String(entry.pressed),
        disabled: entry.disabled,
        ...entry.attrs,
      },
      icon(doc, entry.icon, entry.flipIcon),
      h(doc, "span", { class: "rst-menu-label" }, entry.label),
      entry.shortcut ? h(doc, "kbd", { class: "rst-menu-kbd", dir: "ltr" }, entry.shortcut) : null,
    );
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => {
      close(false);
      entry.run();
    });
    buttons.push(btn);
    el.append(btn);
  }
  while (el.lastElementChild?.matches("[role=separator]")) el.lastElementChild.remove();

  let closed = false;
  const onDocDown = (e: Event) => {
    const t = e.target as Node;
    if (!el.contains(t) && !anchor.contains(t)) close(false);
  };
  function close(restoreFocus = true) {
    if (closed) return;
    closed = true;
    doc.removeEventListener("pointerdown", onDocDown, true);
    el.remove();
    anchor.setAttribute("aria-expanded", "false");
    if (restoreFocus) anchor.focus();
    opts.onClose?.();
  }

  el.addEventListener("keydown", (e) => {
    const enabled = buttons.filter((b) => !b.disabled);
    const i = enabled.indexOf(doc.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (e.key === "ArrowDown") next = enabled[(i + 1) % enabled.length];
    else if (e.key === "ArrowUp") next = enabled[(i - 1 + enabled.length) % enabled.length];
    else if (e.key === "Home") next = enabled[0];
    else if (e.key === "End") next = enabled[enabled.length - 1];
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    } else if (e.key === "Tab") {
      close(false);
      return;
    }
    if (next) {
      e.preventDefault();
      next.focus();
    }
  });

  refresh();
  layer.append(el);
  positionPopup(el, anchor, layer, opts.rtl);
  anchor.setAttribute("aria-expanded", "true");
  doc.addEventListener("pointerdown", onDocDown, true);
  (buttons.find((b) => !b.disabled) ?? el).focus();
  return { el, close, refresh };
}
