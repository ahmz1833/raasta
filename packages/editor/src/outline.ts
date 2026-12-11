import { detectDirection } from "@raasta/core";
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
  const lines = source.split("\n");
  let fence: string | null = null;
  let inFrontmatter = lines[0]?.trim() === "---";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (inFrontmatter) {
      if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) inFrontmatter = false;
      continue;
    }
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
    if (i > 0 && prev && prev.trim() && SETEXT_RE.test(line) && !/^\s*([-*+>]|\d+[.)]|#)/.test(prev) && !SETEXT_RE.test(prev)) {
      const last = out[out.length - 1];
      if (!last || last.line !== i) out.push({ level: line.trim()[0] === "=" ? 1 : 2, text: clean(prev), line: i });
    }
  }
  return out;
}

function clean(s: string): string {
  return s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_~`]+/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export class Outline {
  readonly el: HTMLElement;
  private list: HTMLElement;
  private sig = "";

  constructor(
    private doc: Document,
    private t: (k: string) => string,
    private go: (line: number) => void,
  ) {
    const toggle = h(doc, "button", { type: "button", class: "rst-icon-btn rst-outline-toggle", "aria-expanded": "true", "aria-label": t("shell.outline"), title: t("shell.outline") }, icon(doc, ICONS.outline, true));
    this.list = h(doc, "ol", { class: "rst-outline-list" });
    this.el = h(doc, "nav", { class: "rst-outline", "aria-label": t("shell.outline"), "data-open": "true" }, toggle, this.list);
    toggle.addEventListener("click", () => {
      const open = this.el.dataset.open !== "true";
      this.el.dataset.open = String(open);
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  update(source: string) {
    const heads = extractHeadings(source);
    const sig = heads.map((x) => `${x.level}:${x.line}:${x.text}`).join("\n");
    if (sig === this.sig) return;
    this.sig = sig;
    const { doc } = this;
    if (!heads.length) {
      this.list.replaceChildren(h(doc, "li", { class: "rst-outline-empty" }, this.t("shell.outlineEmpty")));
      return;
    }
    const min = Math.min(...heads.map((x) => x.level));
    this.list.replaceChildren(
      ...heads.map((x) => {
        const b = h(doc, "button", { type: "button", class: "rst-outline-item", "data-line": x.line, dir: detectDirection(x.text) ?? "auto" }, x.text || "…");
        b.addEventListener("click", () => this.go(x.line));
        const li = h(doc, "li", { "data-level": x.level }, b);
        // CSSOM, not a style attribute: strict CSP (webviews) blocks inline style attributes.
        li.style.setProperty("--rst-outline-depth", String(x.level - min));
        return li;
      }),
    );
  }

  destroy() {
    this.el.remove();
  }
}
