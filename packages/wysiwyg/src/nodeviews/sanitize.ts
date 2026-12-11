import { isSafePreviewUrl } from "./dom.js";

const ALLOWED_TAGS = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "cite", "code", "dd", "del", "details", "dfn", "div", "dl", "dt",
  "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li", "mark",
  "ol", "p", "pre", "q", "s", "samp", "section", "small", "span", "strong", "sub", "summary", "sup", "table",
  "tbody", "td", "tfoot", "th", "thead", "time", "tr", "u", "ul", "var", "header", "footer", "aside", "article",
]);

/** Elements removed with their content (everything else unknown is unwrapped). */
const DROP_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "template", "noscript", "link", "meta", "base", "form", "input",
  "button", "textarea", "select", "frame", "frameset", "applet", "svg", "math", "title",
]);

const ALLOWED_ATTRS = new Set([
  "class", "dir", "lang", "title", "alt", "width", "height", "colspan", "rowspan", "role", "datetime", "open", "start",
  "reversed", "align",
]);

function cleanAttributes(el: Element) {
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase();
    if (name === "href" || name === "src") {
      if (isSafePreviewUrl(attr.value, name === "src" ? "image" : "link")) continue;
    } else if (ALLOWED_ATTRS.has(name) || name.startsWith("data-") || name.startsWith("aria-")) {
      continue;
    }
    el.removeAttribute(attr.name);
  }
  if (el.tagName === "A") {
    el.setAttribute("rel", "noopener noreferrer nofollow");
    el.setAttribute("target", "_blank");
  }
}

function cleanTree(parent: Node) {
  for (const child of [...parent.childNodes]) {
    if (child.nodeType === 3) continue;
    if (child.nodeType !== 1) {
      child.remove();
      continue;
    }
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) {
      el.remove();
      continue;
    }
    cleanTree(el);
    if (!ALLOWED_TAGS.has(tag)) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    cleanAttributes(el);
  }
}

/**
 * Strict allowlist sanitizer for component previews. Parses with DOMParser
 * (inert: no scripts run, no resources load) and imports the cleaned nodes.
 */
export function sanitizeHtml(html: string, doc: Document = document): DocumentFragment {
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  cleanTree(parsed.body);
  const frag = doc.createDocumentFragment();
  for (const node of [...parsed.body.childNodes]) frag.append(doc.importNode(node, true));
  return frag;
}
