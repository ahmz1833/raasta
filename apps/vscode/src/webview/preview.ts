import { createPreview, type PreviewHandle } from "@raasta/renderer";
import type { PreviewInitMessage, PreviewMessage, WebviewMessage } from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { applyView, preparePage, renderOptions, scrollToAnchor } from "./document.js";
import { applySyntax, requestSyntax, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<{ topLine: number }>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const root = document.getElementById("root")!;

let preview: PreviewHandle | null = null;

interface Anchor {
  line: string;
  end: string | null;
  top: number;
  bottom: number;
}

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

/**
 * Where the top of the preview is: the last block that starts at or above it, and how far down that block the top is.
 * Blocks do not all change height by the same factor, so a share of the total height drifts.
 */
function readingPlace(dom: HTMLElement): { index: number; line: string; end: string | null; fraction: number } | null {
  const y = dom.scrollTop;
  if (y <= 0) return null;
  const list = anchors(dom);
  let index = -1;
  for (const [i, a] of list.entries()) {
    if (a.top <= y && (index < 0 || a.top >= list[index]!.top)) index = i;
  }
  if (index < 0) return null;
  const a = list[index]!;
  const height = a.bottom - a.top;
  return { index, line: a.line, end: a.end, fraction: height > 0 ? (y - a.top) / height : 0 };
}

/** Change how the document looks and stay at the same place in it. */
function restyle(change: () => void): void {
  const { dom } = preview!;
  const place = readingPlace(dom);
  change();
  if (!place) return;
  const list = anchors(dom);
  const same = (a: Anchor | undefined) => a?.line === place.line && a.end === place.end;
  const a = same(list[place.index]) ? list[place.index] : list.find(same);
  if (a) dom.scrollTop = a.top + place.fraction * (a.bottom - a.top);
}

function followLink(href: string): void {
  if (!href.startsWith("#")) return post({ type: "openLink", href });
  preview!.flush();
  scrollToAnchor(preview!.dom, href);
}

function start(init: PreviewInitMessage): void {
  preparePage(root, "raasta-preview", init, followLink);
  const created = createPreview(root, renderOptions(init));
  preview = created;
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
      return preview ? restyle(() => applyView(root, data.view)) : undefined;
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
