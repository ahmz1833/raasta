import { createPreview, type PreviewHandle } from "@raasta/renderer";
import type { PreviewInitMessage, PreviewMessage, WebviewMessage } from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { applyView, preparePage, renderOptions, scrollToAnchor } from "./document.js";
import { applySyntax, requestSyntax, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<{ topLine: number }>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const root = document.getElementById("root")!;

let preview: PreviewHandle | null = null;

/** Change how the document looks and stay at the same place in it. */
function restyle(change: () => void): void {
  const { dom } = preview!;
  const ratio = dom.scrollTop / dom.scrollHeight;
  change();
  dom.scrollTop = ratio * dom.scrollHeight;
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
