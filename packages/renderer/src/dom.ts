import type { Element as HastElement, Root as HastRoot, RootContent } from "hast";
import { toDom } from "hast-util-to-dom";
import { fromHtml } from "hast-util-from-html";
import type { ComponentMountHandle, ComponentRenderContext, TextDirection } from "@raasta/core";
import { wrapAttachedSymbols } from "./bidi.js";
import type { BuildState } from "./render.js";
import { createCodeCopyButton } from "./code-copy.js";
import { mountTableScroll } from "./table-scroll.js";
import { mountMermaidDiagram } from "./mermaid.js";
import { isSafeUrl, sanitizeTree } from "./sanitize.js";

export interface MountedComponent {
  el: HTMLElement;
  handle: ComponentMountHandle | undefined;
}

const STYLE_MARK = "data-rst-style";

/**
 * hast-util-to-dom writes `style` with setAttribute, which a strict CSP (`style-src` without
 * 'unsafe-inline', e.g. VS Code webviews) blocks. KaTeX layout depends on those styles, so they
 * are moved to CSSOM (`el.style.cssText`), which CSP does not restrict.
 */
export function hastToFragment(tree: HastRoot, doc: Document): DocumentFragment {
  const styles: string[] = [];
  const visit = (nodes: RootContent[]) => {
    for (const node of nodes) {
      if (node.type !== "element") continue;
      const el = node as HastElement;
      const style = el.properties?.style;
      if (style != null && style !== "") {
        el.properties = { ...el.properties, style: undefined, [STYLE_MARK]: String(styles.length) };
        styles.push(String(style));
      }
      visit(el.children);
      if (el.content) visit(el.content.children);
    }
  };
  visit(tree.children);
  wrapAttachedSymbols(tree);
  const frag = toDom(tree, { document: doc, fragment: true }) as DocumentFragment;
  if (styles.length) {
    for (const el of frag.querySelectorAll<HTMLElement>(`[${STYLE_MARK}]`)) {
      const css = styles[Number(el.getAttribute(STYLE_MARK))];
      el.removeAttribute(STYLE_MARK);
      if (css) el.style.cssText = css;
    }
  }
  return frag;
}

function fillSlot(el: HTMLElement, children: DocumentFragment, fallbackAppend: boolean): void {
  if (!children.childNodes.length) return;
  const slot = el.querySelector('[data-rst-slot="children"]');
  if (slot) slot.append(children);
  else if (fallbackAppend) el.append(children);
}

/**
 * Mount registered components (innermost first so outer components receive mounted children)
 * and resolve async preview URLs. Element output from `render`/`mount` is host code and trusted;
 * string output goes through the sanitizer.
 */
export function hydrate(root: DocumentFragment | HTMLElement, st: BuildState, doc: Document): MountedComponent[] {
  const { ctx } = st;
  const mounted: MountedComponent[] = [];
  for (const header of root.querySelectorAll(".rst-code-block > .rst-code-header")) {
    const code = header.nextElementSibling?.querySelector(":scope > code");
    if (!code) continue;
    // mdast-util-to-hast appends one newline to nonempty code, even without a trailing blank line.
    header.append(createCodeCopyButton(doc, () => code.textContent.replace(/\n$/, ""), (key) => ctx.messages[key] ?? key));
  }
  for (const table of root.querySelectorAll("table")) {
    const handle = mountTableScroll(table, ctx.messages["preview.scrollTable"] ?? "Scroll table horizontally");
    if (handle) mounted.push({ el: table, handle });
  }
  const placeholders = [...root.querySelectorAll<HTMLElement>("[data-rst-ph]")].reverse();
  for (const el of placeholders) {
    const [nonce, idx] = (el.getAttribute("data-rst-ph") ?? "").split(":");
    el.removeAttribute("data-rst-ph");
    const entry = nonce === st.nonce ? st.entries[Number(idx)] : undefined;
    if (!entry || entry.kind !== "component") continue;
    const { spec } = entry;
    const children = doc.createDocumentFragment();
    children.append(...el.childNodes);
    const rctx: ComponentRenderContext = {
      props: entry.props,
      children,
      dir: (el.getAttribute("dir") as TextDirection | null) ?? ctx.dir,
      locale: ctx.locale,
      target: ctx.target,
    };
    try {
      if (spec.mount) {
        const handle = spec.mount(el, rctx) ?? undefined;
        fillSlot(el, children, false);
        mounted.push({ el, handle });
        continue;
      }
      if (spec.render) {
        const out = spec.render(rctx);
        if (typeof out === "string") {
          const safe = sanitizeTree(fromHtml(out, { fragment: true }) as HastRoot, ctx.schema);
          el.append(hastToFragment(safe, doc));
        } else if (out && typeof out === "object" && "nodeType" in out) {
          el.append(out);
        }
      }
      fillSlot(el, children, true);
    } catch (error) {
      el.classList.add("rst-component-error");
      el.append(children);
      if (typeof console !== "undefined") console.error(`[raasta] component <${spec.name}> failed to render`, error);
    }
  }
  for (const img of root.querySelectorAll<HTMLImageElement>("img[data-rst-src]")) {
    const [nonce, idx] = img.getAttribute("data-rst-src")!.split(":");
    img.removeAttribute("data-rst-src");
    const pending = nonce === st.nonce ? st.images[Number(idx)] : undefined;
    pending?.then(
      (u) => {
        if (typeof u === "string" && isSafeUrl(u, "image")) img.setAttribute("src", u);
      },
      () => {},
    );
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-rst-mermaid-id]")) {
    const [nonce, idx] = (el.getAttribute("data-rst-mermaid-id") ?? "").split(":");
    el.removeAttribute("data-rst-mermaid-id");
    const entry = nonce === st.nonce ? st.entries[Number(idx)] : undefined;
    if (!entry || entry.kind !== "mermaid") continue;
    const cancel = mountMermaidDiagram(el, entry.code, {
      theme: ctx.theme,
      mermaidStyle: ctx.mermaidStyle,
      styleNonce: ctx.styleNonce,
      errorMessage: ctx.messages["mermaid.error"],
      loadingMessage: ctx.messages["mermaid.loading"],
    });
    mounted.push({ el, handle: { destroy: cancel } });
  }
  return mounted;
}

export function destroyMounted(list: MountedComponent[]): void {
  for (const m of list) {
    try {
      m.handle?.destroy?.();
    } catch {
      /* host component errors must not break the preview */
    }
  }
}
