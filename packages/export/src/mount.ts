import type { ExportSource, PdfOptions } from "./index.js";

export function mountExportWorkspace(host: HTMLElement, source: ExportSource, options: PdfOptions = {}) {
  const controller = new AbortController();
  const root = host.ownerDocument.createElement("section");
  root.className = "rst-export";
  root.textContent = "Loading export…";
  host.append(root);
  const ready = import("./workspace.js")
    .then(({ mount }) => {
      if (!controller.signal.aborted) mount(root, source, options, controller.signal);
    })
    .catch(() => {
      root.textContent = "Could not load export controls.";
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

export function mountExportButton(host: HTMLElement, source: ExportSource, options: PdfOptions = {}) {
  const doc = host.ownerDocument;
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = "Export PDF";
  button.className = "rst-export-button";
  button.setAttribute("aria-haspopup", "dialog");
  host.append(button);
  let close: (() => void) | undefined;
  button.onclick = () => {
    if (close) return;
    const dialog = doc.createElement("dialog");
    dialog.className = "rst-export-dialog";
    dialog.setAttribute("aria-label", "Export PDF");
    dialog.style.cssText = "width:min(1140px,94vw);height:90dvh;padding:0;border:0;border-radius:12px";
    doc.body.append(dialog);
    const workspace = mountExportWorkspace(dialog, source, options);
    const dismiss = doc.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = "×";
    dismiss.setAttribute("aria-label", "Close export");
    dismiss.style.cssText =
      "position:absolute;top:12px;right:14px;font:24px/1 system-ui;background:none;border:none;cursor:pointer;color:inherit";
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
      close?.();
      button.remove();
    },
  };
}
