import type { Link, Nodes, Parents, PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmAutolinkLiteralFromMarkdown } from "mdast-util-gfm-autolink-literal";
import { defaultHandlers, type Handle, type Handlers, type Info, type State } from "mdast-util-to-markdown";
import { gfm } from "micromark-extension-gfm";

/* ------------------------------------------------------------------ */
/* Attention edge whitespace                                            */
/* ------------------------------------------------------------------ */

const ATTENTION = new Set(["strong", "emphasis", "delete"]);
const EDGE_WS_START = /^[ \t\r\n]+/;
const EDGE_WS_END = /[ \t\r\n]+$/;

/**
 * Move leading/trailing whitespace out of `strong`/`emphasis`/`delete`.
 * WYSIWYG selections often include the space after a word; CommonMark cannot
 * open or close attention next to whitespace, so the serializer would otherwise
 * emit `**&#x20;x**`. Moving the space outside renders identically.
 * Copy-on-write: returns the input when nothing changes.
 */
export function hoistAttentionWhitespace<T extends Nodes>(node: T): T {
  if (!("children" in node)) return node;
  const children = node.children as Nodes[];
  let out: Nodes[] | null = null;
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    const fixed = hoistAttentionWhitespace(child);
    let replacement: Nodes[] | null = null;
    if (ATTENTION.has(fixed.type)) replacement = splitEdges(fixed as Parents & PhrasingContent);
    if (replacement || fixed !== child) {
      out ??= children.slice(0, i);
      if (replacement) out.push(...replacement);
      else out.push(fixed);
    } else if (out) out.push(child);
  }
  return out ? ({ ...node, children: out } as T) : node;
}

function splitEdges(node: Parents & PhrasingContent): Nodes[] | null {
  const kids = node.children as PhrasingContent[];
  const first = kids[0];
  const last = kids[kids.length - 1];
  const lead = first?.type === "text" ? (EDGE_WS_START.exec(first.value)?.[0] ?? "") : "";
  const trail = last?.type === "text" ? (EDGE_WS_END.exec(last.value)?.[0] ?? "") : "";
  if (!lead && !trail) return null;
  if (kids.length === 1 && first!.type === "text" && lead.length >= first!.value.length) {
    return [{ type: "text", value: first!.value }];
  }
  const inner = kids.slice();
  if (lead) inner[0] = { ...(first as { type: "text"; value: string }), value: (first as { value: string }).value.slice(lead.length) };
  if (trail) {
    const l = inner[inner.length - 1] as { type: "text"; value: string };
    inner[inner.length - 1] = { ...l, value: l.value.slice(0, l.value.length - trail.length) };
  }
  const out: Nodes[] = [];
  if (lead) out.push({ type: "text", value: lead });
  out.push({ ...node, children: inner.filter((n) => n.type !== "text" || n.value !== "") } as Nodes);
  if (trail) out.push({ type: "text", value: trail });
  return out;
}

/* ------------------------------------------------------------------ */
/* Readable character references                                        */
/* ------------------------------------------------------------------ */

/**
 * mdast-util-to-markdown forces emphasis flanking by encoding the character
 * just outside (or inside) a delimiter run as `&#x…;`. That is correct and
 * parses back to the same tree, so we keep the strategy, but for the invisible
 * characters Persian text actually hits (bold guillemet-quoted word followed
 * by ZWNJ + suffix needs the ZWNJ encoded) we swap in the named references,
 * which read as intent: `**«…»**&zwnj;…` instead of `**«…»**&#x200C;…`.
 * Letters stay hex-encoded (rare: a letter glued to `**«…»**`).
 */
const NAMED_REFS: Record<string, string> = {
  "200C": "&zwnj;",
  "200D": "&zwj;",
  "200E": "&lrm;",
  "200F": "&rlm;",
  A0: "&nbsp;",
};
const HEX_REF_RE = /&#x(200C|200D|200E|200F|A0);/g;

function mentionsHexRef(node: Nodes): boolean {
  const n = node as unknown as Record<string, unknown>;
  for (const key of ["value", "url", "title", "alt"]) {
    const v = n[key];
    if (typeof v === "string" && v.includes("&#")) return true;
  }
  if (Array.isArray(n.attributes)) {
    for (const a of n.attributes as Array<{ value?: unknown }>) {
      const v = a.value;
      if (typeof v === "string" ? v.includes("&#") : v && typeof v === "object" && String((v as { value: unknown }).value).includes("&#"))
        return true;
    }
  }
  if ("children" in node) for (const c of node.children as Nodes[]) if (mentionsHexRef(c)) return true;
  return false;
}

function withNamedRefs(handle: Handle): Handle {
  return (node, parent, state, info) => {
    const out = handle(node, parent, state, info);
    // Literal `&#…` in the subtree (code, text, attributes) could be confused with an encoding; leave it.
    if (!out.includes("&#x") || mentionsHexRef(node)) return out;
    return out.replace(HEX_REF_RE, (_, hex: string) => NAMED_REFS[hex]!);
  };
}

/* ------------------------------------------------------------------ */
/* GFM autolink literals                                                */
/* ------------------------------------------------------------------ */

const literalCache = new Map<string, boolean>();
const gfmExt = [gfm()];
const gfmLiteralFrom = [gfmAutolinkLiteralFromMarkdown()];

function formsLiteral(context: string, offset: number, text: string, url: string): boolean {
  const key = `${offset}\u0000${context}\u0000${url}`;
  let ok = literalCache.get(key);
  if (ok === undefined) {
    ok = false;
    const para = fromMarkdown(context, { extensions: gfmExt, mdastExtensions: gfmLiteralFrom }).children[0];
    if (para?.type === "paragraph") {
      for (const c of para.children) {
        if (
          c.type === "link" &&
          c.position?.start.offset === offset &&
          c.url === url &&
          c.children.length === 1 &&
          c.children[0]!.type === "text" &&
          c.children[0]!.value === text
        ) {
          ok = true;
          break;
        }
      }
    }
    if (literalCache.size > 2000) literalCache.clear();
    literalCache.set(key, ok);
  }
  return ok;
}

/** Text of a link that could be written as a bare GFM literal (`https://…`, `www.…`, `a@b.c`). */
function literalCandidate(node: Link): string | null {
  if (node.title || node.children.length !== 1) return null;
  const child = node.children[0]!;
  if (child.type !== "text") return null;
  const v = child.value;
  if (!v || /[\s<>]/.test(v)) return null;
  if (v === node.url || "http://" + v === node.url || "mailto:" + v === node.url) return v;
  return null;
}

/**
 * Keep GFM autolink literals bare instead of `[url](url)` (MDX forbids `<url>`),
 * but only after proving the surrounding text still yields the same link.
 */
function createLinkHandler(autolinks: boolean, fallback: Handle): Handle {
  const handle: Handle = (node: Link, parent, state: State, info: Info) => {
    if (autolinks && parent) {
      const bare = literalCandidate(node);
      if (bare) {
        const siblings = (parent as Parents).children as RootContent[];
        const index = state.indexStack[state.indexStack.length - 1] ?? -1;
        const prev = siblings[index - 1];
        const next = siblings[index + 1];
        const before = prev?.type === "text" ? prev.value.slice(-8) : info.before.slice(-1);
        const after = next?.type === "text" ? next.value.slice(0, 32) : info.after.slice(0, 1);
        if (siblings[index] === node && formsLiteral(before + bare + after, before.length, bare, node.url)) {
          return bare;
        }
      }
    }
    return fallback(node, parent, state, info);
  };
  const peek = (node: Link, parent: Parents | undefined, state: State, info: Info): string => {
    if (autolinks) {
      const bare = literalCandidate(node);
      if (bare) return bare.charAt(0);
    }
    return (fallback as unknown as { peek: Handle }).peek(node, parent, state, info);
  };
  return Object.assign(handle, { peek });
}

/* ------------------------------------------------------------------ */
/* Handler set                                                          */
/* ------------------------------------------------------------------ */

/**
 * Handlers layered on top of the syntax extensions. Extensions override
 * defaults too (GFM task lists replace `paragraph`), so each wrapper chains to
 * whatever the extensions registered.
 */
export function persianSafeHandlers(
  exts: ToExtension[],
  autolinks: boolean,
  extra: Partial<Handlers>,
): Partial<Handlers> {
  const base = (type: "paragraph" | "heading" | "tableCell" | "link"): Handle | undefined =>
    findExtensionHandler(exts, type) ?? (defaultHandlers as Partial<Handlers>)[type];
  const handlers: Partial<Handlers> = { ...extra };
  for (const type of ["paragraph", "heading", "tableCell"] as const) {
    const h = base(type);
    if (h) handlers[type] = withNamedRefs(h);
  }
  handlers.link = createLinkHandler(autolinks, base("link")!);
  return handlers;
}

export type ToExtension = { handlers?: Partial<Handlers>; extensions?: ToExtension[] };

/** Find a handler contributed by a to-markdown extension (e.g. GFM's `tableCell`). */
export function findExtensionHandler(exts: ToExtension[], type: keyof Handlers): Handle | undefined {
  let found: Handle | undefined;
  for (const ext of exts) {
    const inner = ext.extensions ? findExtensionHandler(ext.extensions, type) : undefined;
    found = ext.handlers?.[type] ?? inner ?? found;
  }
  return found;
}
