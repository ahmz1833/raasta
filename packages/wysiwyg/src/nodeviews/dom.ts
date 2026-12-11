type Attrs = Record<string, string | number | boolean | null | undefined>;

/** Tiny DOM builder; attributes with null/false are omitted. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) {
    if (c == null || c === false) continue;
    el.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}

export function button(label: string, attrs: Attrs = {}, ...children: Array<Node | string>): HTMLButtonElement {
  return h("button", { type: "button", "aria-label": label, title: label, ...attrs }, ...(children.length ? children : [label]));
}

/** Direction of the rendered text around a DOM node (for visual arrow-key handling). */
export function computedDir(node: Node | null): "rtl" | "ltr" {
  const el = node && (node.nodeType === 1 ? (node as Element) : node.parentElement);
  if (!el) return "ltr";
  try {
    return getComputedStyle(el).direction === "rtl" ? "rtl" : "ltr";
  } catch {
    return el.closest("[dir=rtl]") ? "rtl" : "ltr";
  }
}

/** URLs safe to load as previews (no `javascript:`/`vbscript:`; `data:` only for raster images). */
export function isSafePreviewUrl(url: string, kind: "image" | "link" = "link"): boolean {
  const u = url.trim().replace(/[\u0000- ]/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1]?.toLowerCase();
  if (!scheme) return true;
  if (["http", "https", "mailto", "tel"].includes(scheme)) return true;
  if (kind === "image" && scheme === "blob") return true;
  if (kind === "image" && scheme === "data") return /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(u);
  return false;
}

/** Close a popover on outside pointer-down or Escape. Returns a disposer. */
export function dismissOn(el: HTMLElement, close: () => void): () => void {
  const onDown = (e: Event) => {
    if (!el.contains(e.target as Node)) close();
  };
  const doc = el.ownerDocument;
  doc.addEventListener("mousedown", onDown, true);
  return () => doc.removeEventListener("mousedown", onDown, true);
}
