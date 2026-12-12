import type { BlockDirection, TextDirection } from "@raasta/core";

export function directionIconPath(direction: TextDirection, override: BlockDirection): string {
  const glyph = override === "auto" ? "M6.5 11 10 3l3.5 8M8 8h4" : "M11 3v8M14 3v8M15 3H8a2.5 2.5 0 0 0 0 5h3";
  const arrow = direction === "rtl" ? "M17 16H3m3-3-3 3 3 3" : "M3 16h14m-3-3 3 3-3 3";
  return glyph + arrow;
}

/** Built-in icons as path data; rendered with DOM APIs (no markup parsing). */
const PATHS: Record<string, string> = {
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M19 4h-9M14 20H5M15 4 9 20",
  strike: "M16 4H9a3 3 0 0 0-2.8 4M14 12a4 4 0 0 1 0 8H6M4 12h16",
  code: "m16 18 6-6-6-6M8 6l-6 6 6 6",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  inlineMath: "M18 7V4H6l6 8-6 8h12v-3",
  toggleDir: directionIconPath("ltr", "auto"),
  clearFormatting: "M4 7V4h16v3M9 20h6M12 4v16M3 3l18 18",
  paragraph: "M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13",
  bulletList: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  orderedList: "M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1",
  taskList: "M3 5h5v5H3zM3 16l2 2 4-4M12 7h9M12 17h9",
  blockquote: "M6 17h3l2-4V7H5v6h3zM14 17h3l2-4V7h-6v6h3z",
  callout: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
  codeBlock: "M4 4h16v16H4zM10 10l-2 2 2 2M14 10l2 2-2 2",
  mermaid: "M9 3h6v5H9zM12 8v4M6 16v-4h12v4M3 16h6v5H3zM15 16h6v5h-6z",
  mathBlock: "M4 4h16v16H4zM15 8H9l3 4-3 4h6",
  table: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18",
  hr: "M3 12h18",
  image: "M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21",
  frontmatter: "M14 2H6v20h12V6zM14 2v4h4M8 13h8M8 17h5",
  component: "M7 8l-4 4 4 4M17 8l4 4-4 4M14 4l-4 16",
  addRowBefore: "M3 14h18v7H3zM12 3v8M8 7h8",
  addRowAfter: "M3 3h18v7H3zM12 13v8M8 17h8",
  addColumnBefore: "M14 3h7v18h-7zM3 12h8M7 8v8",
  addColumnAfter: "M3 3h7v18H3zM13 12h8M17 8v8",
  deleteRow: "M3 9h18v6H3zM10 2l4 4M14 2l-4 4",
  deleteColumn: "M9 3h6v18H9zM2 10l4 4M6 10l-4 4",
  deleteTable: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
  moveUp: "M12 19V5M5 12l7-7 7 7",
  moveDown: "M12 5v14M19 12l-7 7-7-7",
  moveLeft: "M19 12H5M12 19l-7-7 7-7",
  moveRight: "M5 12h14M12 5l7 7-7 7",
  alignLeft: "M3 6h18M3 12h12M3 18h16",
  alignCenter: "M3 6h18M6 12h12M4 18h16",
  alignRight: "M3 6h18M9 12h12M5 18h16",
  alignNone: "M3 6h18M3 12h18M3 18h18",
  drag: "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
  open: "M15 3h6v6M10 14 21 3M18 13v6H3V6h8",
  remove: "M18 6 6 18M6 6l12 12",
  edit: "M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z",
  check: "M20 6 9 17l-5-5",
  plus: "M12 5v14M5 12h14",
  duplicate: "M8 8h12v12H8zM4 16V4h12",
};

const TEXT_ICONS: Record<string, string> = {
  heading1: "H1",
  heading2: "H2",
  heading3: "H3",
  heading4: "H4",
  heading5: "H5",
  heading6: "H6",
  insertZwnj: "ZW",
};

const SVG_NS = "http://www.w3.org/2000/svg";

export function createIcon(doc: Document, name: string): Element {
  const path = PATHS[name];
  if (!path) {
    const span = doc.createElement("span");
    span.className = "rst-icon rst-icon-text";
    span.setAttribute("aria-hidden", "true");
    span.textContent = TEXT_ICONS[name] ?? name.slice(0, 2).toUpperCase();
    return span;
  }
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "rst-icon");
  svg.setAttribute("viewBox", name === "toggleDir" ? "0 0 20 20" : "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", name === "drag" ? "3" : "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const p = doc.createElementNS(SVG_NS, "path");
  p.setAttribute("d", path);
  svg.appendChild(p);
  return svg;
}

/**
 * Host-provided SVG icons (component specs, slash extensions) are rendered
 * through `<img>` with a data URL: scripts and event handlers inside an SVG
 * never run in image context, so no sanitizer is needed.
 */
export function createCustomIcon(doc: Document, svg: string): Element {
  if (!/^\s*<svg[\s>]/i.test(svg)) {
    const span = doc.createElement("span");
    span.className = "rst-icon rst-icon-text";
    span.setAttribute("aria-hidden", "true");
    span.textContent = [...svg.trim()].slice(0, 2).join("");
    return span;
  }
  const img = doc.createElement("img");
  img.className = "rst-icon";
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return img;
}

export function iconFor(doc: Document, name: string | undefined, custom?: string): Element {
  return custom ? createCustomIcon(doc, custom) : createIcon(doc, name ?? "paragraph");
}
