type Attrs = Record<string, string | number | boolean | null | undefined>;
type Child = Node | string | null | undefined | false;

/** Tiny element factory; attribute values are always set as text, never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Attrs = {},
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "style") el.style.cssText = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(typeof c === "string" ? doc.createTextNode(c) : c);
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const ALLOWED_SVG = new Set(["svg", "path", "circle", "rect", "line", "polyline", "polygon", "g", "ellipse"]);
const ALLOWED_SVG_ATTR =
  /^(d|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|width|height|points|viewBox|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|transform|opacity|fill-rule|clip-rule)$/;

/**
 * Builds an icon from trusted (built-in) or host-provided SVG markup. Host markup is
 * re-created element by element from an allowlist, so scripts / handlers / hrefs never survive.
 */
export function icon(doc: Document, markup: string | undefined, flip = false): SVGElement | null {
  if (!markup) return null;
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
  if (!parsed || parsed.nodeName.toLowerCase() !== "svg") return null;
  const copy = (src: Element): SVGElement | null => {
    const name = src.nodeName.toLowerCase();
    if (!ALLOWED_SVG.has(name)) return null;
    const el = doc.createElementNS(SVG_NS, name) as SVGElement;
    for (const attr of src.attributes) if (ALLOWED_SVG_ATTR.test(attr.name)) el.setAttribute(attr.name, attr.value);
    for (const child of src.children) {
      const c = copy(child);
      if (c) el.append(c);
    }
    return el;
  };
  const svg = copy(parsed);
  if (!svg) return null;
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", flip ? "rst-icon rst-icon-flip" : "rst-icon");
  if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", "0 0 20 20");
  return svg;
}

export function isMac(): boolean {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  return !!nav && /Mac|iPhone|iPad/.test(nav.platform || nav.userAgent);
}

/** `Mod-Shift-x` → `Ctrl+Shift+X` / `⌘⇧X`. */
export function formatShortcut(key: string): string {
  const mac = isMac();
  const parts = key.split("-").filter((p, i, all) => p !== "" || i === all.length - 1);
  return parts
    .map((p) => {
      if (p === "Mod") return mac ? "⌘" : "Ctrl";
      if (p === "Shift") return mac ? "⇧" : "Shift";
      if (p === "Alt") return mac ? "⌥" : "Alt";
      if (p === "Ctrl") return mac ? "⌃" : "Ctrl";
      if (p === "" || p === "Space") return "Space";
      return p.length === 1 ? p.toUpperCase() : p;
    })
    .join(mac ? "" : "+");
}

/** Matches a keyboard event against a `Mod-Shift-x` style binding. */
export function matchKey(e: KeyboardEvent, binding: string): boolean {
  const parts = binding.split("-");
  const key = parts.pop()!;
  const mods = new Set(parts);
  const mod = isMac() ? e.metaKey : e.ctrlKey;
  if (mods.has("Mod") !== mod) return false;
  if (mods.has("Shift") !== e.shiftKey) return false;
  if (mods.has("Alt") !== e.altKey) return false;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === key || k === key.toLowerCase()) return true;
  // A Persian layout sends its own letter for the key, and Option on macOS sends a symbol.
  if (/^[a-z]$/.test(key) && k.length === 1 && k > "\x7f") return e.code === `Key${key.toUpperCase()}`;
  // Shifted punctuation (`?` for `/`) depends on the layout; fall back to the physical key.
  return key === "/" && e.code === "Slash";
}

export function schedule(cb: () => void): () => void {
  if (typeof requestAnimationFrame === "function") {
    const id = requestAnimationFrame(cb);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(cb, 16);
  return () => clearTimeout(id);
}
