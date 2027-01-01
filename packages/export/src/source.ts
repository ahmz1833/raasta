import {
  capturePreviewStyle,
  resolveExportStyle,
  type ExportSource,
  type PdfOptions,
  type PreviewStyle,
} from "./index.js";

function readStyle({ editor, preview }: ExportSource, spacing: number): PreviewStyle {
  if (preview) return capturePreviewStyle(preview, undefined, spacing);
  const root = editor.root;
  const active = root.querySelector<HTMLElement>(".rst-preview");
  if (active) return capturePreviewStyle({ dom: active, flush() {} }, undefined, spacing);
  const visual = root.querySelector<HTMLElement>(".rst-wysiwyg");
  if (visual?.querySelector(".ProseMirror"))
    return capturePreviewStyle({ dom: visual, flush() {} }, undefined, spacing);
  const doc = root.ownerDocument;
  const host = doc.createElement("div");
  host.className = "rst-preview";
  host.hidden = true;
  const content = doc.createElement("div");
  content.className = "rst-content";
  host.append(content);
  for (const tag of ["p", "h1", "a", "th", "pre"]) content.append(doc.createElement(tag));
  root.append(host);
  try {
    return capturePreviewStyle({ dom: host, flush() {} }, undefined, spacing);
  } finally {
    host.remove();
  }
}

export function sourceStyle(source: ExportSource, options: PdfOptions) {
  const snapshot = readStyle(source, options.lineSpacing ?? source.editor.getOptions().layout.lineSpacing);
  return resolveExportStyle(snapshot, options, source.palettes);
}
