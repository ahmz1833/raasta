import type { Fragment } from "prosemirror-model";

const URL_TEXT_RE = /^(?:(?:(?:https?|ftps?):\/\/|www\.|mailto:|tel:)\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i;

function stripUrlWrapper(s: string): string {
  return s
    .trim()
    .replace(/^(?:https?:\/\/|mailto:)/i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** True when link text itself is a URL or autolink literal and should render as an LTR isolate. */
export function isUrlLinkText(text: string, href: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (URL_TEXT_RE.test(trimmed)) return true;
  if (!href) return false;
  // Browsers often percent-encode a pasted href but display the original characters.
  let decoded = href;
  try {
    decoded = decodeURI(href);
  } catch {
    // A literal percent sign is valid clipboard text.
  }
  if (trimmed === href || trimmed === decoded) return true;
  const normText = stripUrlWrapper(trimmed);
  const normHref = stripUrlWrapper(decoded);
  return normText.length > 0 && normText === normHref;
}

type UrlRange = [from: number, to: number];
const cache = new WeakMap<Fragment, UrlRange[]>();

/** Fragment-relative URL ranges. Formatting changes can split one link into several text nodes. */
export function urlLinkRanges(content: Fragment): UrlRange[] {
  const cached = cache.get(content);
  if (cached) return cached;
  const out: UrlRange[] = [];
  let offset = 0;
  for (let i = 0; i < content.childCount;) {
    const child = content.child(i++);
    const from = offset;
    offset += child.nodeSize;
    const link = child.isText && child.marks.find((m) => m.type.name === "link");
    if (!link) continue;
    let text = child.text!;
    while (i < content.childCount) {
      const next = content.child(i);
      if (!next.isText || !link.isInSet(next.marks)) break;
      text += next.text!;
      offset += next.nodeSize;
      i++;
    }
    if (isUrlLinkText(text, String(link.attrs.href ?? ""))) out.push([from, offset]);
  }
  cache.set(content, out);
  return out;
}
