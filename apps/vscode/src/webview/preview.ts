import { bindPreviewLinks, createPreview, scrollToAnchor, type PreviewHandle } from "@raasta/renderer";
import type { PreviewInitMessage, PreviewMessage, WebviewMessage } from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { applyView, preparePage, renderOptions } from "./document.js";
import { createPreviewOutline } from "@raasta/editor";
import { restyle as restyleDom } from "./reading-place.js";
import { applySyntax, requestSyntax, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<{ topLine: number }>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const root = document.getElementById("root")!;

let preview: PreviewHandle | null = null;
let outline: ReturnType<typeof createPreviewOutline>;
let justified = false;

const restyle = (change: () => void): void => restyleDom(preview!.dom, change);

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

function start(init: PreviewInitMessage): void {
  preparePage(root, "raasta-preview", init);
  justified = init.view.justifyParagraphs;
  const created = createPreview(root, renderOptions(init));
  preview = created;
  bindPreviewLinks(created, (href) => post({ type: "openLink", href }));
  watchEditorFontSize();
  watchTheme(root, post, (theme) => {
    root.style.colorScheme = theme;
    restyle(() => created.setOptions({ theme }));
  });
  created.update(toLf(init.text));
  created.flush();

  outline = createPreviewOutline(created.dom, {
    locale: init.locale,
    visible: init.showOutline,
    layout: init.view.outlineLayout,
    preservePosition: restyle,
  });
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
      return preview ? scrollToAnchor(preview, data.href) : undefined;
    case "syntax":
      return applySyntax(data);
    case "outline":
      return outline?.show(data.visible);
    case "locale":
      if (!preview) return;
      root.lang = data.locale;
      outline.localize(data.locale);
      return restyle(() => preview!.setOptions({ locale: data.locale }));
    case "view":
      return preview
        ? restyle(() => {
            applyView(root, data.view);
            outline.setLayout(data.view.outlineLayout);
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
