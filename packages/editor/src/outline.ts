import { detectDirection, type ChromeConfig } from "@raasta/core";
import { h, icon } from "./dom.js";
import { ICONS } from "./icons.js";

export interface Heading {
  level: number;
  text: string;
  line: number;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const ATX_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;

/** Cheap line scan (no full parse) so the outline can refresh on every idle tick. */
export function extractHeadings(source: string): Heading[] {
  const out: Heading[] = [];
  const lines = source.split(/\r?\n/);
  let fence: string | null = null;
  const end = lines[0]?.trim() === "---" ? lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line)) : -1;
  for (let i = end + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const f = FENCE_RE.exec(line);
    if (f) {
      if (!fence) fence = f[1]![0]!.repeat(f[1]!.length);
      else if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    const m = ATX_RE.exec(line);
    if (m) {
      out.push({ level: m[1]!.length, text: clean(m[2] ?? ""), line: i + 1 });
      continue;
    }
    const prev = lines[i - 1];
    if (
      i > 0 &&
      prev &&
      prev.trim() &&
      SETEXT_RE.test(line) &&
      !/^\s*([-*+>]|\d+[.)]|#)/.test(prev) &&
      !SETEXT_RE.test(prev)
    ) {
      const last = out[out.length - 1];
      if (!last || last.line !== i) out.push({ level: line.trim()[0] === "=" ? 1 : 2, text: clean(prev), line: i });
    }
  }
  return out;
}

function clean(s: string): string {
  return s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
    .replace(/[*~`]+/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

export class Outline<T extends Pick<Heading, "level" | "text"> & { line?: number; dir?: string } = Heading> {
  readonly el: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly panel: HTMLElement;
  private list: HTMLOListElement;
  private links: HTMLButtonElement[] = [];
  private sig?: string;
  private current = -1;
  private pin: HTMLButtonElement;
  private observer?: ResizeObserver;
  private layout: ChromeConfig["outlineLayout"];
  private host!: HTMLElement;
  private dismiss!: () => void;

  constructor(
    private doc: Document,
    private t: Translate,
    private go: (heading: T, index: number) => void,
    open = true,
    onToggle?: (open: boolean) => void,
  ) {
    const label = t("shell.outline");
    this.toggle = h(
      doc,
      "button",
      { type: "button", class: "rst-icon-btn rst-outline-toggle", "aria-label": label, title: label },
      icon(doc, ICONS.outline, true),
    );
    this.list = h(doc, "ol", { class: "rst-outline-list" });
    this.panel = h(doc, "nav", { class: "rst-outline-panel", "aria-label": label }, this.list);
    const pinLabel = t("shell.pinOutline");
    this.pin = h(
      doc,
      "button",
      { type: "button", class: "rst-outline-pin", title: pinLabel, "aria-label": pinLabel },
      icon(doc, ICONS.pin),
    );
    this.pin.addEventListener("click", () => this.setLayout(this.floating ? "docked" : "floating"));
    const header = h(doc, "div", { class: "rst-outline-header" }, this.toggle, h(doc, "span", {}, label), this.pin);
    this.el = h(doc, "div", { class: "rst-outline" }, header, this.panel);
    this.dismiss = () => (onToggle ? onToggle(false) : this.show(false));
    this.show(open);
    this.toggle.addEventListener("click", () => {
      const next = !!this.panel.hidden;
      if (onToggle) onToggle(next);
      else this.show(next);
    });
  }

  get floating() {
    return this.el.dataset.layout === "floating";
  }

  mount(host: HTMLElement, layout: ChromeConfig["outlineLayout"]) {
    this.host = host;
    host.prepend(this.el);
    this.setLayout(layout);
    const Observer = this.doc.defaultView?.ResizeObserver;
    if (Observer) {
      this.observer = new Observer(() => this.arrange());
      this.observer.observe(host);
    }
    this.doc.addEventListener("pointerdown", this.outside, true);
    host.addEventListener("keydown", this.escape);
  }

  setLayout(layout: ChromeConfig["outlineLayout"]) {
    this.layout = layout ?? "auto";
    this.arrange();
  }

  private arrange() {
    const width = this.host.clientWidth;
    const preview = this.host.hasAttribute("data-rst-outline-host");
    const content = this.host.querySelector(preview ? ".rst-content" : ".ProseMirror");
    const column = content ? parseFloat(this.doc.defaultView!.getComputedStyle(content).maxWidth) : NaN;
    const margin = width >= column + 536;
    const narrow = width <= 760;
    const floating = this.layout === "floating" || (this.layout === "auto" && (margin || (preview && narrow)));
    this.el.dataset.layout = floating ? "floating" : narrow ? "top" : "docked";
    this.el.dataset.overlay = String(floating && !margin);
    this.pin.setAttribute("aria-pressed", String(!floating));
  }

  private outside = (event: PointerEvent) => {
    if (!this.panel.hidden && this.el.dataset.overlay === "true" && !event.composedPath().includes(this.el))
      this.dismiss();
  };

  private escape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !this.panel.hidden && (this.floating || this.el.contains(this.doc.activeElement))) {
      this.dismiss();
      this.toggle.focus();
    }
  };

  show(open: boolean) {
    this.el.dataset.open = String(open);
    this.toggle.setAttribute("aria-expanded", String(open));
    this.panel.hidden = !open;
  }

  update(heads: T[]) {
    const sig = JSON.stringify(heads);
    if (sig === this.sig) return;
    this.sig = sig;
    const { doc, t } = this;
    const collapsed = new Set(
      [...this.list.querySelectorAll('button[aria-expanded="false"]')].map((b) => b.parentElement!.dataset.key),
    );
    const counts = new Map<string, number>();
    const stack: { level: number; item: HTMLLIElement; children?: HTMLOListElement }[] = [];
    this.current = -1;
    this.list.replaceChildren();
    this.links = heads.map((heading, index) => {
      const { level, text, line } = heading;
      while (stack.length && stack.at(-1)!.level >= level) stack.pop();
      const parent = stack.at(-1);
      if (parent && !parent.children) {
        const children = h(doc, "ol");
        parent.children = children;
        children.hidden = collapsed.has(parent.item.dataset.key);
        const label = t("shell.toggleSection", { heading: parent.item.textContent });
        const toggle = h(doc, "button", {
          type: "button",
          class: "rst-outline-branch",
          "aria-label": label,
          title: label,
          "aria-expanded": String(!children.hidden),
        });
        toggle.addEventListener("click", () => {
          children.hidden = !children.hidden;
          toggle.setAttribute("aria-expanded", String(!children.hidden));
        });
        parent.item.prepend(toggle);
        parent.item.append(children);
      }
      const key = level + ":" + text;
      const count = counts.get(key) ?? 0;
      counts.set(key, count + 1);
      const link = h(
        doc,
        "button",
        {
          type: "button",
          class: "rst-outline-item",
          "data-line": line,
          title: text,
          dir: heading.dir || detectDirection(text) || "auto",
        },
        text || "…",
      );
      link.addEventListener("click", () => {
        if (this.el.dataset.overlay === "true") this.dismiss();
        this.go(heading, index);
      });
      const item = h(doc, "li", { "data-level": level, "data-key": count + ":" + key }, link);
      (parent?.children ?? this.list).append(item);
      stack.push({ level, item });
      return link;
    });
    if (!heads.length) this.list.append(h(doc, "li", { class: "rst-outline-empty" }, t("shell.outlineEmpty")));
  }

  highlight(index: number) {
    if (index === this.current) return;
    this.links[this.current]?.removeAttribute("aria-current");
    this.current = index;
    const active = this.links[index];
    active?.setAttribute("aria-current", "location");
    if (!this.el.contains(this.doc.activeElement)) active?.scrollIntoView?.({ block: "nearest" });
  }

  destroy() {
    this.observer?.disconnect();
    this.host.removeEventListener("keydown", this.escape);
    this.doc.removeEventListener("pointerdown", this.outside, true);
    this.el.remove();
  }
}
