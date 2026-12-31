import { isSafeUrl, normalizePersianText, URL_ATTRIBUTES, type ComponentRegistry, type FeatureFlags, type PropValue } from "@raasta/core";
import { Fragment, Slice, type Mark, type Node as PMNode } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { urlLinkRanges } from "../url-text.js";

export const pastePluginKey = new PluginKey("rst-paste");

/* ------------------------------------------------------------------ */
/* HTML cleanup (Word, Google Docs, Telegram, web pages)                */
/* ------------------------------------------------------------------ */

const DROP = new Set([
  "meta", "style", "script", "link", "title", "xml", "noscript", "template", "iframe", "object", "embed", "head",
  "button", "input", "select", "textarea", "form", "svg", "math", "frame", "frameset", "base", "applet",
]);
const IMAGE_URL_PROPS = new Set(["src", "srcset", "poster", "background"]);
const UNWRAP = new Set(["span", "font", "center", "section", "article", "main", "header", "footer", "nav", "aside", "label", "small", "big", "abbr", "cite", "time", "mark", "u", "ins"]);
const KEEP_ATTRS: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title"],
  td: ["colspan", "rowspan", "align"],
  th: ["colspan", "rowspan", "align"],
  ol: ["start"],
  li: ["data-checked"],
};
const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[‍️⃣#*0-9])+$/u;

function isEmojiImage(img: HTMLElement): boolean {
  const alt = img.getAttribute("alt") ?? "";
  if (!alt) return false;
  const cls = img.getAttribute("class") ?? "";
  const src = img.getAttribute("src") ?? "";
  return /emoji/i.test(cls) || /emoji/i.test(src) || EMOJI_RE.test(alt.trim());
}

/** Map inline presentational styles to semantic wrappers before styles are stripped. */
function semanticFromStyle(el: HTMLElement): string[] {
  const style = el.getAttribute("style") ?? "";
  if (!style) return [];
  const tags: string[] = [];
  const weight = /font-weight\s*:\s*([a-z0-9]+)/i.exec(style)?.[1];
  if (weight && (/^bold(er)?$/i.test(weight) || Number(weight) >= 600)) tags.push("strong");
  if (/font-style\s*:\s*italic/i.test(style)) tags.push("em");
  if (/text-decoration[^;]*line-through/i.test(style)) tags.push("s");
  return tags;
}

function wrapChildren(el: HTMLElement, tags: string[]) {
  let target: HTMLElement = el;
  for (const tag of tags) {
    if (el.closest(tag) || target.querySelector(tag)) continue;
    const wrapper = el.ownerDocument.createElement(tag);
    wrapper.append(...target.childNodes);
    target.append(wrapper);
    target = wrapper;
  }
}

function blockDirFromStyle(el: HTMLElement) {
  const style = el.getAttribute("style") ?? "";
  const dir = /direction\s*:\s*(rtl|ltr)/i.exec(style)?.[1]?.toLowerCase();
  if (dir && !el.hasAttribute("dir")) el.setAttribute("dir", dir);
}

function cleanAttributes(el: HTMLElement, tag: string) {
  const keep = KEEP_ATTRS[tag] ?? [];
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase();
    if (name === "dir" && /^(rtl|ltr)$/i.test(attr.value)) {
      el.setAttribute("dir", attr.value.toLowerCase());
      continue;
    }
    if (name === "href" && tag === "a") {
      if (isSafeUrl(attr.value, "link")) continue;
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === "src" && tag === "img") {
      if (isSafeUrl(attr.value, "image")) continue;
      el.removeAttribute(attr.name);
      continue;
    }
    if (keep.includes(name)) continue;
    // Code blocks carry their language in `class="language-x"`.
    if (name === "class" && tag === "code" && /language-[\w+#.-]+/.test(attr.value)) {
      el.setAttribute("class", /language-[\w+#.-]+/.exec(attr.value)![0]);
      continue;
    }
    el.removeAttribute(attr.name);
  }
}

function cleanNode(parent: Node) {
  for (const child of [...parent.childNodes]) {
    if (child.nodeType === 3) continue;
    if (child.nodeType !== 1) {
      child.remove();
      continue;
    }
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (DROP.has(tag) || tag.includes(":") || el.getAttribute("aria-hidden") === "true") {
      // Word's `<o:p>` holds &nbsp; spacers; namespaced VML/Office tags are never content.
      el.remove();
      continue;
    }
    if (tag === "img" && isEmojiImage(el)) {
      el.replaceWith(el.ownerDocument.createTextNode(el.getAttribute("alt") ?? ""));
      continue;
    }
    if (tag === "b" && /^docs-internal-guid/.test(el.id)) {
      cleanNode(el);
      el.replaceWith(...el.childNodes);
      continue;
    }
    const semantic = semanticFromStyle(el);
    // Google Docs: `<b style="font-weight:normal">` is not bold.
    if (tag === "b" && /font-weight\s*:\s*(normal|400)/i.test(el.getAttribute("style") ?? "")) {
      cleanNode(el);
      el.replaceWith(...el.childNodes);
      continue;
    }
    blockDirFromStyle(el);
    cleanNode(el);
    if (semantic.length) wrapChildren(el, semantic);
    if (UNWRAP.has(tag)) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    cleanAttributes(el, tag);
    if (tag === "a" && !el.hasAttribute("href")) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    if (tag === "img" && !el.hasAttribute("src")) {
      el.remove();
      continue;
    }
    if (["strong", "b", "em", "i", "s", "del", "strike", "a", "code"].includes(tag) && !el.textContent && !el.querySelector("img")) {
      el.remove();
      continue;
    }
    if (tag === "p" && !el.textContent?.replace(/[\s ]/g, "") && !el.querySelector("img, br")) el.remove();
  }
}

/** Strip Word / Google Docs / Telegram / web bloat so only semantic HTML reaches the schema parser. */
export function cleanPastedHtml(html: string): string {
  // ProseMirror-origin clipboard (including ours) is already schema-shaped.
  if (/data-pm-slice/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  cleanNode(doc.body);
  return doc.body.innerHTML;
}

/* ------------------------------------------------------------------ */
/* Markdown detection                                                   */
/* ------------------------------------------------------------------ */

const MD_BLOCK = /^ {0,3}(?:#{1,6}\s+\S|>\s?\S|[-*+]\s+\S|\d{1,9}[.)]\s+\S|```|~~~|\$\$\s*$|\|.*\|\s*$|- \[[ xX]\]\s|<[A-Z][\w.]*[\s/>])/m;
const MD_INLINE = /\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|!?\[[^\]\n]*\]\([^)\s]+(?:\s+"[^"]*")?\)|~~[^~\n]+~~|\$[^$\s][^$\n]*\$/;
const MD_DEFINITION = /^ {0,3}\[(?:\\.|[^\[\]\\\n])+\]:\s*\S/m;

export function looksLikeMarkdown(text: string): boolean {
  return MD_BLOCK.test(text) || MD_INLINE.test(text) || MD_DEFINITION.test(text);
}

function isCodeEditorHtml(html: string): boolean {
  return (
    /white-space\s*:\s*pre/i.test(html) &&
    /font-family[^;"]*(monospace|consolas|menlo|courier|monaco)/i.test(html) &&
    !/<(p|h[1-6]|li|table|blockquote|pre)\b/i.test(html)
  );
}

/** Slice whose open sides let a single pasted paragraph merge into the current one. */
export function markdownSlice(markdown: string, pctx: WysiwygPluginContext): Slice {
  const fragment = pctx.parseMarkdown(markdown);
  const openStart = fragment.firstChild?.type.name === "paragraph" ? 1 : 0;
  const openEnd = fragment.lastChild?.type.name === "paragraph" ? 1 : 0;
  return new Slice(fragment, openStart, openEnd);
}

/* ------------------------------------------------------------------ */
/* Persian normalization                                                */
/* ------------------------------------------------------------------ */

// Sentinels keep ZWNJ cleanup from treating text-node edges (mark boundaries) as line edges.
const SENTINEL = "";
const BARE_URL = /(\b(?:(?:https?|ftps?):\/\/|www\.|mailto:)[^\s<>()[\]"'«»،؛]+)/gi;

function normalizeText(text: string, digits: FeatureFlags["pasteDigits"]): string {
  return text.split(BARE_URL).map((part, index) => {
    if (index % 2 === 1 || !part) return part;
    return normalizePersianText(`${SENTINEL}${part}${SENTINEL}`, { digits }).slice(1, -1);
  }).join("");
}

function normalizeFragment(fragment: Fragment, digits: FeatureFlags["pasteDigits"]): Fragment {
  const out: PMNode[] = [];
  const urls = urlLinkRanges(fragment);
  let urlIndex = 0;
  fragment.forEach((node, offset) => {
    if (urls[urlIndex]?.[1] === offset) urlIndex++;
    if (node.isText) {
      const url = urls[urlIndex];
      if ((url && offset >= url[0]) || node.marks.some((m) => m.type.spec.code)) return void out.push(node);
      const text = normalizeText(node.text ?? "", digits);
      if (text) out.push(node.type.schema.text(text, node.marks));
      return;
    }
    // Code/math/raw islands, atoms (raw, components, math, images) keep their content and attrs.
    if (node.type.spec.code || node.isAtom || node.isLeaf) return void out.push(node);
    out.push(node.copy(normalizeFragment(node.content, digits)));
  });
  return Fragment.fromArray(out);
}

export function normalizePastedSlice(slice: Slice, digits: FeatureFlags["pasteDigits"]): Slice {
  return new Slice(normalizeFragment(slice.content, digits), slice.openStart, slice.openEnd);
}

function cleanMarks(marks: readonly Mark[]): readonly Mark[] {
  const safe = marks.filter((m) => m.type.name !== "link" || isSafeUrl(String(m.attrs.href ?? ""), "link"));
  return safe.length === marks.length ? marks : safe;
}

function cleanComponentProps(props: Record<string, PropValue>, name: string, registry: ComponentRegistry): Record<string, PropValue> {
  const spec = registry.get(name);
  let out: Record<string, PropValue> | null = null;
  for (const [key, value] of Object.entries(props)) {
    if (typeof value !== "string") continue;
    const lower = key.toLowerCase();
    if (spec?.props?.[key]?.type !== "url" && !URL_ATTRIBUTES.has(lower)) continue;
    const ctx = IMAGE_URL_PROPS.has(lower) ? "image" : "link";
    if (!isSafeUrl(value, ctx)) {
      out ??= { ...props };
      delete out[key];
    }
  }
  return out ?? props;
}

function sanitizeFragment(fragment: Fragment, registry: ComponentRegistry): Fragment {
  const out: PMNode[] = [];
  fragment.forEach((node) => {
    const marks = cleanMarks(node.marks);
    if (node.isText) {
      out.push(marks === node.marks ? node : node.mark(marks));
      return;
    }
    if (node.type.name === "image") {
      const src = String(node.attrs.src ?? "");
      if (src && !isSafeUrl(src, "image")) return;
      out.push(marks === node.marks ? node : node.mark(marks));
      return;
    }
    if (node.type.name === "component_block" || node.type.name === "component_inline") {
      const props = (node.attrs.props ?? {}) as Record<string, PropValue>;
      const safeProps = cleanComponentProps(props, String(node.attrs.name ?? ""), registry);
      const content = node.type.name === "component_block" ? sanitizeFragment(node.content, registry) : node.content;
      if (safeProps !== props || content !== node.content || marks !== node.marks) {
        out.push(node.type.create({ ...node.attrs, props: safeProps }, content, marks));
      } else {
        out.push(node);
      }
      return;
    }
    if (node.type.spec.code || node.isAtom || node.isLeaf) {
      out.push(marks === node.marks ? node : node.mark(marks));
      return;
    }
    const content = sanitizeFragment(node.content, registry);
    const next = content === node.content ? node : node.copy(content);
    out.push(marks === next.marks ? next : next.mark(marks));
  });
  return Fragment.fromArray(out);
}

/** Drop unsafe link hrefs (keeping text), unsafe images, and unsafe component URL props from pasted slices. */
export function sanitizePastedSlice(slice: Slice, registry: ComponentRegistry): Slice {
  return new Slice(sanitizeFragment(slice.content, registry), slice.openStart, slice.openEnd);
}

function inCode(view: EditorView): boolean {
  return !!view.state.selection.$from.parent.type.spec.code;
}

export function pastePlugin(pctx: WysiwygPluginContext): Plugin {
  const transform = (slice: Slice, view: EditorView): Slice => {
    if (inCode(view)) return slice;
    const safe = sanitizePastedSlice(slice, pctx.engine.registry);
    const f = pctx.getOptions().features;
    if (!f.normalizePersianOnPaste) return safe;
    return normalizePastedSlice(safe, f.pasteDigits);
  };
  return new Plugin({
    key: pastePluginKey,
    props: {
      clipboardTextSerializer: (slice) => pctx.serializeSlice(slice),
      transformPastedHTML: (html) => cleanPastedHtml(html),
      clipboardTextParser: (text, _$context, plain) => {
        if (plain || !looksLikeMarkdown(text)) return null as unknown as Slice;
        return markdownSlice(text, pctx);
      },
      transformPasted: (slice, view) => transform(slice, view),
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data || inCode(view) || !view.editable) return false;
        const html = data.getData("text/html");
        const text = data.getData("text/plain");
        // Code editors (VS Code…) put styled spans on the clipboard; the Markdown source is the real content.
        if (!html || !text || !isCodeEditorHtml(html) || !looksLikeMarkdown(text)) return false;
        const slice = transform(markdownSlice(text, pctx), view);
        view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
        return true;
      },
    },
  });
}
