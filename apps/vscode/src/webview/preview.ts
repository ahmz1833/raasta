import { createPreview, type PreviewHandle } from "@raasta/renderer";
import type { PreviewInitMessage, PreviewMessage, WebviewMessage } from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { applyView, preparePage, renderOptions, scrollToAnchor } from "./document.js";
import { applySyntax, requestSyntax, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<{ topLine: number }>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const root = document.getElementById("root")!;

let preview: PreviewHandle | null = null;
let justified = false;

interface Anchor {
  line: string;
  end: string | null;
  top: number;
  bottom: number;
}

interface AnchorRef {
  index: number;
  line: string;
  end: string | null;
}

type ReadingPlace =
  | { block: AnchorRef; fraction: number }
  | { before: AnchorRef; after: AnchorRef; fraction: number }
  | { afterLast: AnchorRef; offset: number };

/** The blocks of the document, measured from the top of its content. */
function anchors(dom: HTMLElement): Anchor[] {
  const base = dom.scrollTop - dom.getBoundingClientRect().top;
  return [...dom.querySelectorAll<HTMLElement>("[data-source-line]")]
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        line: el.getAttribute("data-source-line")!,
        end: el.getAttribute("data-source-end-line"),
        top: r.top + base,
        bottom: r.top + base + r.height,
        empty: r.height === 0 && r.width === 0,
      };
    })
    .filter((a) => !a.empty);
}

function anchorRef(list: Anchor[], index: number): AnchorRef {
  const { line, end } = list[index]!;
  return { index, line, end };
}

function findAnchor(list: Anchor[], target: AnchorRef): Anchor | undefined {
  const same = (a: Anchor | undefined) => a?.line === target.line && a.end === target.end;
  return same(list[target.index]) ? list[target.index] : list.find(same);
}

/**
 * Where the top of the preview is: either a share of the block spanning it, or a share of the gap
 * between two adjacent blocks. Blocks do not all change height by the same factor, so a share of the
 * total height drifts, and extrapolating past a block's bottom overshoots the next block.
 */
function readingPlace(dom: HTMLElement): ReadingPlace | null {
  const y = dom.scrollTop;
  if (y <= 0) return null;
  const list = anchors(dom);
  let index = -1;
  for (const [i, a] of list.entries()) {
    if (a.top <= y && (index < 0 || a.top >= list[index]!.top)) index = i;
  }
  if (index < 0) return null;
  const a = list[index]!;
  if (y <= a.bottom) {
    const height = a.bottom - a.top;
    return { block: anchorRef(list, index), fraction: height > 0 ? (y - a.top) / height : 0 };
  }
  let next = -1;
  for (const [i, b] of list.entries()) {
    if (b.top > y && (next < 0 || b.top < list[next]!.top)) next = i;
  }
  if (next >= 0) {
    const gap = list[next]!.top - a.bottom;
    return {
      before: anchorRef(list, index),
      after: anchorRef(list, next),
      fraction: gap > 0 ? (y - a.bottom) / gap : 0,
    };
  }
  return { afterLast: anchorRef(list, index), offset: y - a.bottom };
}

/** Change how the document looks and stay at the same place in it. */
function restyle(change: () => void): void {
  const { dom } = preview!;
  const place = readingPlace(dom);
  change();
  if (!place) return;
  const list = anchors(dom);
  if ("block" in place) {
    const a = findAnchor(list, place.block);
    if (a) dom.scrollTop = a.top + place.fraction * (a.bottom - a.top);
  } else if ("after" in place) {
    const a = findAnchor(list, place.before);
    const b = findAnchor(list, place.after);
    if (a && b) dom.scrollTop = a.bottom + place.fraction * Math.max(0, b.top - a.bottom);
    else if (b) dom.scrollTop = b.top;
    else if (a) dom.scrollTop = a.bottom;
  } else {
    const a = findAnchor(list, place.afterLast);
    if (a) dom.scrollTop = a.bottom + place.offset;
  }
}

function watchEditorFontSize(): void {
  // Keep the old size on the preview until restyle has measured the current position.
  const key = "--vscode-editor-font-size";
  const host = document.documentElement;
  const read = () => host.style.getPropertyValue(key) || "initial";
  root.style.setProperty(key, read());
  new MutationObserver(() => {
    const size = read();
    if (size !== root.style.getPropertyValue(key)) restyle(() => root.style.setProperty(key, size));
  }).observe(host, { attributes: true, attributeFilter: ["style"] });
}

function followLink(href: string): void {
  if (!href.startsWith("#")) return post({ type: "openLink", href });
  preview!.flush();
  scrollToAnchor(preview!.dom, href);
}

function start(init: PreviewInitMessage): void {
  preparePage(root, "raasta-preview", init, followLink);
  justified = init.view.justifyParagraphs;
  const created = createPreview(root, renderOptions(init));
  preview = created;
  watchEditorFontSize();
  watchTheme(root, post, (theme) => {
    root.style.colorScheme = theme;
    restyle(() => created.setOptions({ theme }));
  });
  created.update(toLf(init.text));
  created.flush();

  const saved = vscode.getState();
  if (saved) created.scrollToLine(saved.topLine);
  let saving: ReturnType<typeof setTimeout> | undefined;
  created.onScroll((topLine) => {
    clearTimeout(saving);
    saving = setTimeout(() => vscode.setState({ topLine }), 300);
  });
  // The arrow keys and Page Down scroll whatever has the focus.
  if (document.hasFocus()) created.dom.focus();
}

window.addEventListener("message", ({ data }: MessageEvent<PreviewMessage>) => {
  switch (data.type) {
    case "init":
      return preview ? undefined : start(data);
    case "text":
      return preview?.update(toLf(data.text));
    case "anchor":
      return preview ? followLink(data.href) : undefined;
    case "syntax":
      return applySyntax(data);
    case "locale":
      if (!preview) return;
      root.lang = data.locale;
      return restyle(() => preview!.setOptions({ locale: data.locale }));
    case "view":
      return preview
        ? restyle(() => {
            applyView(root, data.view);
            if (data.view.justifyParagraphs !== justified) {
              justified = data.view.justifyParagraphs;
              preview!.setOptions({ justifyParagraphs: justified });
            }
          })
        : undefined;
  }
});

window.addEventListener("focus", (e) => {
  if (e.target === window && document.activeElement === document.body) preview?.dom.focus();
});

// VS Code would undo the last edit of the document, which a preview must never change.
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.keyCode === 90 || e.keyCode === 89)) e.stopPropagation();
});

requestSyntax(post);
post({ type: "ready" });
