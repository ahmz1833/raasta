import { exportPdf, type ExportSource, type PdfOptions } from "./index.js";
import { savePdf } from "./save.js";

// A modal lives outside the editor, so its controls need the host's resolved theme.
function followTheme(editor: HTMLElement, target: HTMLElement, signal: AbortSignal) {
  const win = editor.ownerDocument.defaultView!;
  const tokens = [
    "bg",
    "surface",
    "surface-2",
    "bar-bg",
    "fg",
    "fg-muted",
    "border",
    "accent",
    "accent-fg",
    "warning",
    "danger",
    "shadow",
    "focus-ring",
    "radius",
    "ui-font-size",
  ];
  function sync() {
    const style = win.getComputedStyle(editor);
    for (const token of tokens) {
      const key = "--rst-" + token;
      target.style.setProperty(key, style.getPropertyValue(key));
    }
    target.style.colorScheme = style.colorScheme;
  }
  sync();
  const changes = new MutationObserver(sync);
  changes.observe(editor, { attributeFilter: ["style", "class", "data-theme"] });
  win.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", sync, { signal });
  signal.addEventListener("abort", () => changes.disconnect(), { once: true });
}

export function mountExportWorkspace(host: HTMLElement, source: ExportSource, options: PdfOptions = {}) {
  const controller = new AbortController();
  const root = host.ownerDocument.createElement("section");
  root.className = "rst-export";
  followTheme(source.editor.root, host.classList.contains("rst-export-dialog") ? host : root, controller.signal);
  const loading = host.ownerDocument.createElement("progress");
  loading.setAttribute("aria-label", "Loading export controls");
  loading.style.cssText = "width:100%;height:4px;accent-color:var(--rst-accent)";
  root.append(loading);
  host.append(root);
  const ready = import("./workspace.js")
    .then(({ mount }) => {
      if (!controller.signal.aborted) mount(root, source, options, controller.signal);
    })
    .catch(() => {
      if (!controller.signal.aborted) root.textContent = "Could not load export controls.";
    });
  return {
    root,
    ready,
    destroy() {
      controller.abort();
      root.remove();
    },
  };
}

export function mountExportButton(
  host: HTMLElement,
  source: ExportSource,
  { action = "preview", ...options }: PdfOptions & { action?: "preview" | "download" } = {},
) {
  const doc = host.ownerDocument;
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = action === "download" ? "Download PDF" : "Export PDF";
  button.className = "rst-export-button rst-btn rst-btn-primary";
  const controller = new AbortController();
  followTheme(source.editor.root, button, controller.signal);
  if (action === "preview") button.setAttribute("aria-haspopup", "dialog");
  host.append(button);
  let close: (() => void) | undefined;
  async function download() {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Preparing PDF…";
    button.removeAttribute("title");
    try {
      const file = await exportPdf(source, options);
      if (!controller.signal.aborted) savePdf(doc, file, source.filename);
      button.textContent = "Download PDF";
    } catch (error) {
      button.textContent = "Retry PDF download";
      button.title = String(error);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }
  button.onclick = () => {
    if (close || button.disabled) return;
    if (action === "download") return download();
    const dialog = doc.createElement("dialog");
    dialog.className = "rst-export-dialog rst-dialog";
    dialog.setAttribute("aria-label", "Export PDF");
    dialog.style.cssText = "position:fixed;inset:0;width:min(1190px,95vw);height:92dvh;max-height:92dvh;padding:0";
    const tree = host.getRootNode();
    (tree instanceof ShadowRoot ? tree : doc.body).append(dialog);
    const workspace = mountExportWorkspace(dialog, source, options);
    const dismiss = doc.createElement("button");
    dismiss.type = "button";
    dismiss.className = "rst-export-close rst-icon-btn";
    dismiss.textContent = "×";
    dismiss.setAttribute("aria-label", "Close export");
    dismiss.style.cssText = "position:absolute;z-index:2;top:17px;right:12px;font-size:21px";
    dismiss.onclick = () => dialog.close();
    dialog.append(dismiss);
    close = () => {
      workspace.destroy();
      dialog.remove();
      close = undefined;
    };
    dialog.onclose = close;
    dialog.showModal();
  };
  return {
    button,
    destroy() {
      controller.abort();
      close?.();
      button.remove();
    },
  };
}
