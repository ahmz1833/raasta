import type { Root as HastRoot } from "hast";
import { toDom } from "hast-util-to-dom";
import { fromHtml } from "hast-util-from-html";
import type { ComponentMountHandle, ComponentRenderContext, TextDirection } from "@raasta/core";
import type { BuildState } from "./render.js";
import { isSafeUrl, sanitizeTree } from "./sanitize.js";

export interface MountedComponent {
  el: HTMLElement;
  handle: ComponentMountHandle | undefined;
}

export function hastToFragment(tree: HastRoot, doc: Document): DocumentFragment {
  return toDom(tree, { document: doc, fragment: true }) as DocumentFragment;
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
