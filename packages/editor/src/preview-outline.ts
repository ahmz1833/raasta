import { renderedHeadings } from "@raasta/renderer";
import { createTranslator, getMessages, LOCALE_DIR, type Locale } from "@raasta/core";
import { Outline, type Heading } from "./outline.js";

export interface PreviewOutlineOptions {
  locale?: Locale;
  visible?: boolean;
  preservePosition?: (change: () => void) => void;
}

/** Attach a live outline to a standalone preview. The parent must contain only the preview. */
export function createPreviewOutline(dom: HTMLElement, options: PreviewOutlineOptions = {}) {
  const root = dom.parentElement!;
  const doc = dom.ownerDocument;
  const win = doc.defaultView!;
  let headings: HTMLElement[] = [];
  let jump: { index: number; top: number } | undefined;
  let outline: Outline<Omit<Heading, "line">>;
  root.setAttribute("data-rst-outline-host", "");

  function show(visible: boolean) {
    const change = () => outline.show(visible);
    if (options.preservePosition) options.preservePosition(change);
    else change();
    refresh();
  }

  function go(index: number) {
    if (win.getComputedStyle(outline.panel).position === "absolute") {
      show(false);
      dom.focus();
    }
    headings[index]!.scrollIntoView({ block: "start" });
    // Several headings near the end can share the same final scroll position.
    jump = { index, top: dom.scrollTop };
    highlight();
  }

  function localize(locale: Locale) {
    const visible = outline ? !outline.panel.hidden : (options.visible ?? false);
    outline?.destroy();
    outline = new Outline(doc, createTranslator(getMessages(locale)), (_, index) => go(index), visible, show);
    outline.el.dir = LOCALE_DIR[locale];
    outline.panel.dir = LOCALE_DIR[locale];
    root.prepend(outline.el);
    refresh();
  }

  function refresh() {
    if (outline.panel.hidden) return;
    const next = renderedHeadings(dom);
    if (jump && headings[jump.index] !== next[jump.index]) jump = undefined;
    headings = next;
    outline.update(
      headings.map((h) => ({ level: Number(h.tagName.slice(1)), text: h.textContent.trim(), dir: h.dir })),
    );
    highlight();
  }

  function highlight() {
    if (outline.panel.hidden || !headings.length) return;
    const margin = parseFloat(win.getComputedStyle(headings[0]!).scrollMarginTop);
    const top = dom.getBoundingClientRect().top + margin + 1;
    let low = 0;
    let high = headings.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (headings[mid]!.getBoundingClientRect().top <= top) low = mid + 1;
      else high = mid;
    }
    const bottom = dom.scrollTop > 0 && dom.scrollTop + dom.clientHeight >= dom.scrollHeight - 1;
    if (jump?.top !== dom.scrollTop) jump = undefined;
    const index = jump?.index ?? (bottom ? headings.length - 1 : Math.max(0, low - 1));
    outline.highlight(index);
  }

  function escape(event: KeyboardEvent) {
    if (event.key === "Escape" && !outline.panel.hidden) {
      show(false);
      outline.toggle.focus();
    }
  }

  localize(options.locale ?? "en");
  const resize = new win.ResizeObserver(highlight);
  resize.observe(dom);
  const edits = new win.MutationObserver(refresh);
  edits.observe(dom, { childList: true, subtree: true, characterData: true, attributeFilter: ["dir"] });
  dom.addEventListener("scroll", highlight);
  root.addEventListener("keydown", escape);
  return {
    show,
    localize,
    destroy() {
      resize.disconnect();
      edits.disconnect();
      dom.removeEventListener("scroll", highlight);
      root.removeEventListener("keydown", escape);
      root.removeAttribute("data-rst-outline-host");
      outline.destroy();
    },
  };
}
