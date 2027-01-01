import {
  countStrongDirections,
  findAttachedSymbols,
  hasRtl,
  isSafeUrl,
  leadingDirMark,
  type MermaidStyle,
} from "@raasta/core";

export interface MermaidRenderOptions {
  theme?: "light" | "dark";
  mermaidStyle?: MermaidStyle;
  fontFamily?: string;
  styleNonce?: string;
  doc?: Document;
}

export interface MermaidMountOptions extends MermaidRenderOptions {
  errorMessage?: string;
  loadingMessage?: string;
}

const THEMES = {
  default: { light: "default", dark: "dark" },
  classic: { light: "classic", dark: "classic-dark" },
  neo: { light: "neo", dark: "neo-dark" },
  redux: { light: "redux", dark: "redux-dark" },
  "redux-color": { light: "redux-color", dark: "redux-dark-color" },
} as const satisfies Record<MermaidStyle, Record<"light" | "dark", string>>;

const DEFAULT_FONT = 'Vazirmatn, Vazir, "Segoe UI", Tahoma, system-ui, sans-serif';
const MAX_CACHE = 64;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const FORBIDDEN_SVG_TAGS = new Set([
  "script",
  "foreignobject",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "discard",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
]);
const STYLE_INDEX_ATTR = "data-rst-mmd-s";
const DANGEROUS_CSS_RE = /(?:@import|expression\s*\(|javascript\s*:|-moz-binding)/gi;

const svgCache = new Map<string, string>();
let mermaidPromise: Promise<typeof import("mermaid")["default"]> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();
let nextRenderId = 0;

function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((m) => m.default);
  }
  return mermaidPromise;
}

function enqueueRender<T>(task: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(task, task);
  renderQueue = next.catch(() => {});
  return next;
}

function setCache(key: string, value: string): void {
  if (svgCache.has(key)) svgCache.delete(key);
  svgCache.set(key, value);
  if (svgCache.size > MAX_CACHE) {
    const oldest = svgCache.keys().next().value;
    if (oldest !== undefined) svgCache.delete(oldest);
  }
}

function directionAwareSvg(markup: string): string {
  if (!hasRtl(markup)) return markup;
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  if (parsed.querySelector("parsererror")) return markup;
  const root = parsed.documentElement;
  // Keep physical start/end anchors, even when the host page is RTL.
  root.setAttribute("direction", "ltr");
  for (const label of root.querySelectorAll("text, tspan[x]")) {
    label.setAttribute("unicode-bidi", "plaintext");
    const text = label.textContent ?? "";
    if (label.childElementCount || !hasRtl(text)) continue;
    const base = leadingDirMark(text) ?? countStrongDirections(text).first;
    if (!base) continue;
    // A neutral prefix such as @ would otherwise appear after the package name.
    const parts: (string | Element)[] = [];
    let end = 0;
    for (const range of findAttachedSymbols(text, base)) {
      const span = parsed.createElementNS(SVG_NAMESPACE, "tspan");
      span.setAttribute("direction", range.dir);
      span.setAttribute("unicode-bidi", "embed");
      span.textContent = text.slice(range.from, range.to);
      parts.push(text.slice(end, range.from), span);
      end = range.to;
    }
    if (parts.length) label.replaceChildren(...parts, text.slice(end));
  }
  return new XMLSerializer().serializeToString(root);
}

/** Render Mermaid source to raw SVG markup (cached & serialized; throws on invalid diagram). */
export function renderMermaidSvg(code: string, opts: MermaidRenderOptions = {}): Promise<string> {
  const style = opts.mermaidStyle ?? "default";
  const palette = Object.hasOwn(THEMES, style) ? THEMES[style] : THEMES.default;
  const theme = opts.theme === "dark" ? palette.dark : palette.light;
  const fontFamily = opts.fontFamily ?? DEFAULT_FONT;
  const cacheKey = `${theme}\0${fontFamily}\0${code}`;
  const cached = svgCache.get(cacheKey);
  if (cached !== undefined) return Promise.resolve(cached);

  return enqueueRender(async () => {
    const hit = svgCache.get(cacheKey);
    if (hit !== undefined) return hit;

    const doc = opts.doc ?? globalThis.document;
    if (!doc?.body) throw new Error("[raasta] Mermaid rendering requires a browser Document with body");

    const mermaid = await loadMermaid();
    let id: string;
    do {
      id = `rst-mmd-${++nextRenderId}`;
    } while (doc.getElementById(id));
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme,
      fontFamily,
    });
    const result = await mermaid.render(id, code);
    const svg = directionAwareSvg(result.svg);
    setCache(cacheKey, svg);
    return svg;
  });
}

function isSafeSvgHref(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("#")) return true;
  return isSafeUrl(trimmed, "link");
}

/**
 * Parse and sanitize Mermaid SVG output for safe insertion into `doc`.
 * Strips active tags/handlers/unsafe URLs, attaches `styleNonce` to `<style>`, and moves inline
 * `style="..."` attributes to CSSOM so strict CSP `style-src-attr 'none'` stays satisfied.
 */
export function sanitizeMermaidSvg(svgMarkup: string, doc: Document, styleNonce?: string): SVGSVGElement | null {
  if (!svgMarkup.trim() || typeof DOMParser === "undefined") return null;
  const parsed = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
  if (parsed.querySelector("parsererror")) return null;
  const root = parsed.documentElement;
  if (!root || root.namespaceURI !== SVG_NAMESPACE || root.localName !== "svg") return null;

  const inlineStyles: string[] = [];
  const elements = [root, ...root.querySelectorAll("*")];
  for (const el of elements) {
    if (el !== root && !root.contains(el)) continue;
    const tag = el.localName.toLowerCase();
    if (el.namespaceURI !== SVG_NAMESPACE || FORBIDDEN_SVG_TAGS.has(tag)) {
      el.remove();
      continue;
    }
    if (tag === "style") {
      if (el.textContent) el.textContent = el.textContent.replace(DANGEROUS_CSS_RE, "/* blocked */");
      if (styleNonce) el.setAttribute("nonce", styleNonce);
    }
    for (const attr of [...el.attributes]) {
      const lower = attr.name.toLowerCase();
      if (lower.startsWith("on")) {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((lower === "href" || lower === "xlink:href" || lower === "src") && !isSafeSvgHref(attr.value)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (lower === "style") {
        const cleanCss = attr.value.replace(DANGEROUS_CSS_RE, "");
        el.removeAttribute(attr.name);
        if (cleanCss.trim()) {
          el.setAttribute(STYLE_INDEX_ATTR, String(inlineStyles.length));
          inlineStyles.push(cleanCss);
        }
      }
    }
  }

  const imported = doc.importNode(root, true) as unknown as SVGSVGElement;
  imported.setAttribute("role", "img");

  if (styleNonce) {
    for (const styleEl of imported.querySelectorAll("style")) {
      (styleEl as unknown as { nonce: string }).nonce = styleNonce;
      styleEl.setAttribute("nonce", styleNonce);
    }
  }

  if (inlineStyles.length) {
    for (const el of [imported, ...imported.querySelectorAll(`[${STYLE_INDEX_ATTR}]`)]) {
      const idxAttr = el.getAttribute(STYLE_INDEX_ATTR);
      if (idxAttr == null) continue;
      el.removeAttribute(STYLE_INDEX_ATTR);
      const css = inlineStyles[Number(idxAttr)];
      const style = (el as unknown as { style?: CSSStyleDeclaration }).style;
      if (css && style) {
        style.cssText = css;
      }
    }
  }

  return imported;
}

/**
 * Mount and auto-update a Mermaid diagram inside `container`.
 * Returns a cancellation callback so stale async renders never overwrite newer diagram updates.
 */
export function mountMermaidDiagram(container: HTMLElement, code: string, opts: MermaidMountOptions = {}): () => void {
  const doc = container.ownerDocument;
  const gen = String((Number(container.dataset.mermaidGen ?? "0") || 0) + 1);
  container.dataset.mermaidGen = gen;
  let cancelled = false;

  if (!code.trim()) {
    container.replaceChildren();
    delete container.dataset.mermaidState;
    return () => {
      cancelled = true;
    };
  }

  container.dataset.mermaidState = "loading";
  if (!container.querySelector("svg")) {
    const loading = doc.createElement("div");
    loading.className = "rst-mermaid-loading";
    loading.textContent = opts.loadingMessage ?? "Rendering diagram…";
    container.replaceChildren(loading);
  }

  void renderMermaidSvg(code, { ...opts, doc }).then(
    (svgMarkup) => {
      if (cancelled || container.dataset.mermaidGen !== gen) return;
      const svg = sanitizeMermaidSvg(svgMarkup, doc, opts.styleNonce);
      if (!svg) {
        renderError(container, doc, opts.errorMessage ?? "Invalid Mermaid diagram", "Empty SVG output");
        return;
      }
      container.replaceChildren(svg);
      container.dataset.mermaidState = "ready";
    },
    (err: unknown) => {
      if (cancelled || container.dataset.mermaidGen !== gen) return;
      const detail = err instanceof Error ? err.message : String(err);
      renderError(container, doc, opts.errorMessage ?? "Invalid Mermaid diagram", detail);
    },
  );

  return () => {
    cancelled = true;
  };
}

function renderError(container: HTMLElement, doc: Document, titleText: string, detailText: string): void {
  const box = doc.createElement("div");
  box.className = "rst-mermaid-error";
  box.setAttribute("role", "alert");

  const title = doc.createElement("strong");
  title.className = "rst-mermaid-error-title";
  title.textContent = titleText;
  box.append(title);

  if (detailText) {
    const detail = doc.createElement("pre");
    detail.className = "rst-mermaid-error-detail";
    detail.textContent = detailText;
    box.append(detail);
  }

  container.replaceChildren(box);
  container.dataset.mermaidState = "error";
}
