import type { Locale } from "@raasta/editor";
import { message } from "../shared/messages.js";
import { renderedHeadings } from "./document.js";
import { restyle } from "./reading-place.js";

function button(label: string, action: () => void) {
  const element = document.createElement("button");
  element.type = "button";
  element.title = label;
  element.setAttribute("aria-label", label);
  element.addEventListener("click", action);
  return element;
}

export class PreviewOutline {
  private panel = document.createElement("nav");
  private toggle = button("", () => this.show(!!this.panel.hidden));
  private list = document.createElement("ol");
  private headings: HTMLElement[] = [];
  private links: HTMLButtonElement[] = [];
  private signature = "";
  private current = -1;
  private jump?: { index: number; top: number };
  private narrow = matchMedia("(max-width: 760px)");

  constructor(
    root: HTMLElement,
    private dom: HTMLElement,
    private locale: Locale,
    visible: boolean,
  ) {
    this.toggle.className = "outline-toggle";
    this.panel.className = "preview-outline";
    this.panel.hidden = true;
    this.panel.append(this.list);
    root.prepend(this.toggle, this.panel);
    this.localize(locale);
    this.show(visible);
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.panel.hidden) {
        this.show(false);
        this.toggle.focus();
      }
    });
    dom.addEventListener("scroll", () => this.highlight());
    new ResizeObserver(() => this.highlight()).observe(dom);
    new MutationObserver(() => this.refresh()).observe(dom, { childList: true, subtree: true, characterData: true });
  }

  localize(locale: Locale) {
    this.locale = locale;
    const label = message(locale, "outline");
    this.toggle.title = label;
    this.toggle.setAttribute("aria-label", label);
    this.panel.setAttribute("aria-label", label);
    this.panel.dir = locale === "fa" ? "rtl" : "ltr";
    this.signature = "";
    this.refresh();
  }

  show(visible: boolean) {
    this.toggle.setAttribute("aria-expanded", String(visible));
    if (visible === this.panel.hidden)
      restyle(this.dom, () => {
        this.panel.hidden = !visible;
      });
    this.refresh();
  }

  private refresh() {
    if (this.panel.hidden) return;
    this.headings = renderedHeadings(this.dom);
    const signature = JSON.stringify(this.headings.map((h) => [h.tagName, h.textContent]));
    if (signature !== this.signature) {
      this.signature = signature;
      this.build();
    }
    this.highlight();
  }

  private build() {
    const collapsed = new Set(
      [...this.list.querySelectorAll('button[aria-expanded="false"]')].map((b) => b.parentElement!.dataset.key),
    );
    const stack: { level: number; item: HTMLLIElement; children?: HTMLOListElement }[] = [];
    const counts = new Map<string, number>();
    this.list.replaceChildren();
    this.current = -1;
    this.jump = undefined;
    this.links = this.headings.map((heading, index) => {
      const level = Number(heading.tagName.slice(1));
      while (stack.length && stack.at(-1)!.level >= level) stack.pop();
      const parent = stack.at(-1);
      if (parent && !parent.children) {
        const children = document.createElement("ol");
        parent.children = children;
        children.hidden = collapsed.has(parent.item.dataset.key);
        const toggle = button(message(this.locale, "toggleSection", parent.item.textContent), () => {
          children.hidden = !children.hidden;
          toggle.setAttribute("aria-expanded", String(!children.hidden));
        });
        toggle.setAttribute("aria-expanded", String(!children.hidden));
        parent.item.prepend(toggle);
        parent.item.append(children);
      }
      const item = document.createElement("li");
      const text = heading.textContent.trim() || "…";
      const key = level + ":" + text;
      const count = counts.get(key) ?? 0;
      counts.set(key, count + 1);
      item.dataset.key = count + ":" + key;
      const link = button(text, () => {
        if (this.narrow.matches) {
          this.show(false);
          this.dom.focus();
        }
        this.headings[index]!.scrollIntoView({ block: "start" });
        // Near the end, several headings can share the same final scroll position.
        this.jump = { index, top: this.dom.scrollTop };
        this.highlight();
      });
      link.dir = "auto";
      link.textContent = text;
      item.append(link);
      (parent?.children ?? this.list).append(item);
      stack.push({ level, item });
      return link;
    });
    if (!this.links.length) this.list.textContent = message(this.locale, "outlineEmpty");
  }

  private highlight() {
    if (this.panel.hidden || !this.headings.length) return;
    const margin = parseFloat(getComputedStyle(this.headings[0]!).scrollMarginTop);
    const top = this.dom.getBoundingClientRect().top + margin + 1;
    let low = 0;
    let high = this.headings.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.headings[mid]!.getBoundingClientRect().top <= top) low = mid + 1;
      else high = mid;
    }
    const bottom = this.dom.scrollTop > 0 && this.dom.scrollTop + this.dom.clientHeight >= this.dom.scrollHeight - 1;
    if (this.jump?.top !== this.dom.scrollTop) this.jump = undefined;
    const index = this.jump?.index ?? (bottom ? this.headings.length - 1 : Math.max(0, low - 1));
    if (index === this.current) return;
    this.links[this.current]?.removeAttribute("aria-current");
    this.current = index;
    const active = this.links[index]!;
    active.setAttribute("aria-current", "location");
    if (!this.panel.contains(document.activeElement)) active.scrollIntoView({ block: "nearest" });
  }
}
