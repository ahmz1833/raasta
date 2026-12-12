import { isSafeUrl } from "@raasta/core";

export interface MermaidRenderOptions {
  theme?: "light" | "dark";
  fontFamily?: string;
  styleNonce?: string;
  doc?: Document;
}

export interface MermaidMountOptions extends MermaidRenderOptions {
  errorMessage?: string;
  loadingMessage?: string;
}

const DEFAULT_FONT = 'Vazirmatn, Vazir, "Segoe UI", Tahoma, system-ui, sans-serif';
const MAX_CACHE = 64;
const FORBIDDEN_SVG_TAGS = new Set([
  "script",
  "foreignobject",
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

function applyNonceDeep(node: Node, nonce: string, setAttr: Element["setAttribute"]): void {
  if (node.nodeType === 1) {
    const el = node as Element;
    if (el.tagName.toLowerCase() === "style") {
      (el as unknown as { nonce: string }).nonce = nonce;
      setAttr.call(el, "nonce", nonce);
    }
    for (const styleEl of el.querySelectorAll("style")) {
      (styleEl as unknown as { nonce: string }).nonce = nonce;
      setAttr.call(styleEl, "nonce", nonce);
    }
  } else if (node.nodeType === 11) {
    for (const child of (node as DocumentFragment).childNodes) applyNonceDeep(child, nonce, setAttr);
  }
}

/**
 * Mermaid v12 inserts an un-nonced `<style>` and uses `setAttribute("style", ...)` on its
 * temporary measurement container in `document.body`. Scoping CSSOM + nonce interception strictly
 * to nodes inside our offscreen host avoids global side effects while preventing CSP violations.
 */
async function withScopedCspGuard<T>(host: HTMLElement, nonce: string | undefined, run: () => Promise<T>): Promise<T> {
  if (!nonce) return run();

  const origSetAttribute = Element.prototype.setAttribute;
  const origInsertBefore = Node.prototype.insertBefore;
  const origAppendChild = Node.prototype.appendChild;
  const origAppend = Element.prototype.append;

  Element.prototype.setAttribute = function patchedSetAttribute(this: Element, name: string, value: string) {
    if (name.toLowerCase() === "style" && host.contains(this) && "style" in this && (this as HTMLElement).style) {
      (this as HTMLElement).style.cssText = String(value);
      return;
    }
    return origSetAttribute.call(this, name, value);
  };

  Node.prototype.insertBefore = function patchedInsertBefore<N extends Node>(
    this: Node,
    node: N,
    child: Node | null,
  ): N {
    if (host.contains(this)) applyNonceDeep(node, nonce, origSetAttribute);
    return origInsertBefore.call(this, node, child) as N;
  };

  Node.prototype.appendChild = function patchedAppendChild<N extends Node>(this: Node, node: N): N {
    if (host.contains(this)) applyNonceDeep(node, nonce, origSetAttribute);
    return origAppendChild.call(this, node) as N;
  };

  Element.prototype.append = function patchedAppend(this: Element, ...nodes: Array<Node | string>) {
    if (host.contains(this)) {
      for (const n of nodes) if (typeof n !== "string") applyNonceDeep(n, nonce, origSetAttribute);
    }
    return origAppend.apply(this, nodes);
  };

  try {
    return await run();
  } finally {
    Element.prototype.setAttribute = origSetAttribute;
    Node.prototype.insertBefore = origInsertBefore;
    Node.prototype.appendChild = origAppendChild;
    Element.prototype.append = origAppend;
  }
}

/** Render Mermaid source to raw SVG markup (cached & serialized; throws on invalid diagram). */
export function renderMermaidSvg(code: string, opts: MermaidRenderOptions = {}): Promise<string> {
  const theme = opts.theme === "dark" ? "dark" : "light";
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
    const id = `rst-mmd-${++nextRenderId}`;
    const host = doc.createElement("div");
    host.style.position = "fixed";
    host.style.left = "-99999px";
    host.style.top = "0";
    host.style.visibility = "hidden";
    host.style.pointerEvents = "none";
    doc.body.append(host);

    try {
      const result = await withScopedCspGuard(host, opts.styleNonce, async () => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          suppressErrorRendering: true,
          htmlLabels: false,
          flowchart: { htmlLabels: false },
          theme: theme === "dark" ? "dark" : "default",
          fontFamily,
        });
        return mermaid.render(id, code, host);
      });
      setCache(cacheKey, result.svg);
      return result.svg;
    } finally {
      host.remove();
      doc.getElementById(id)?.remove();
      doc.getElementById(`d${id}`)?.remove();
    }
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
  if (!root || root.tagName.toLowerCase() !== "svg") return null;

  const inlineStyles: string[] = [];
  const elements = [root, ...root.querySelectorAll("*")];
  for (const el of elements) {
    if (el !== root && !root.contains(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (FORBIDDEN_SVG_TAGS.has(tag)) {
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
