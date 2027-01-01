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
  const palette = (
    mode: "light" | "dark",
    background: string,
    ink: string,
    accent: string,
    tint: string,
    border: string,
  ) => ({
    ...snapshot,
    mode,
    background,
    ink,
    heading: ink,
    accent,
    tint,
    codeBackground: tint,
    grid: { ...snapshot.grid, color: border },
  });
  return resolveExportStyle(snapshot, options, {
    light: palette("light", "#ffffff", "#1f2328", "#0b7285", "#f7f7f5", "#e1e0dc"),
    dark: palette("dark", "#1b1c1f", "#e6e6e3", "#3bc9db", "#232428", "#36383e"),
    ...source.palettes,
  });
}
