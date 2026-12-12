import type { Element, Nodes, Properties, Root } from "hast";
import { defaultSchema, sanitize, type Schema } from "hast-util-sanitize";

/** Classes users (and our handlers) may carry through the sanitizer. */
const CLASS_RE = /^(?:rst-[\w-]+|language-[\w+#.-]+|katex[\w-]*|task-list-item|contains-task-list|footnotes|sr-only|data-footnote-backref)$/;

const OUR_DATA = [
  "dataSourceLine",
  "dataSourceEndLine",
  "dataCallout",
  "dataCalloutFold",
  "dataComponent",
  "dataComponentUnknown",
  "dataRstSlot",
  "dataRstPh",
  "dataRstSrc",
  "dataRstMermaidId",
  "dataMermaidState",
  "dataFootnoteBackref",
  "dataFootnoteRef",
  "dataFootnotes",
];

const DROP_WITH_CONTENT = [
  "script",
  "style",
  "template",
  "textarea",
  "title",
  "noscript",
  "noembed",
  "noframes",
  "xmp",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "select",
  "option",
];

const ALLOWED_TAGS = [
  ...(defaultSchema.tagNames ?? []),
  "abbr",
  "bdi",
  "bdo",
  "caption",
  "cite",
  "colgroup",
  "col",
  "dfn",
  "figcaption",
  "figure",
  "mark",
  "small",
  "u",
  "wbr",
  "aside",
  "center",
];

function baseAttributes(): NonNullable<Schema["attributes"]> {
  const out: NonNullable<Schema["attributes"]> = {};
  for (const [tag, defs] of Object.entries(defaultSchema.attributes ?? {})) {
    // Per-tag className allowlists would shadow our global class rule.
    out[tag] = (defs ?? []).filter((d) => (typeof d === "string" ? d : d[0]) !== "className");
  }
  out["*"] = [...(out["*"] ?? []), ["className", CLASS_RE], "lang", "ariaHidden", "role", ...OUR_DATA];
  out.td = [...(out.td ?? []), "align"];
  out.th = [...(out.th ?? []), "align"];
  out.img = [...(out.img ?? []), "alt", "title", "loading"];
  out.a = [...(out.a ?? []), "title"];
  out.input = [["disabled", true], ["type", "checkbox"], "checked"];
  return out;
}

export const BASE_SCHEMA: Schema = {
  ...defaultSchema,
  tagNames: ALLOWED_TAGS,
  attributes: baseAttributes(),
  strip: DROP_WITH_CONTENT,
  protocols: {
    href: ["http", "https", "mailto", "tel"],
    cite: ["http", "https"],
    longDesc: ["http", "https"],
    src: ["http", "https", "data", "blob"],
  },
};

/** Merge a host-supplied partial schema (hast-util-sanitize shape) into the base allowlist. */
export function extendSchema(extra: Record<string, unknown> | undefined): Schema {
  if (!extra) return BASE_SCHEMA;
  const e = extra as Schema;
  const attributes = { ...BASE_SCHEMA.attributes };
  for (const [tag, defs] of Object.entries(e.attributes ?? {})) attributes[tag] = [...(attributes[tag] ?? []), ...(defs ?? [])];
  return {
    ...BASE_SCHEMA,
    ...e,
    tagNames: [...(BASE_SCHEMA.tagNames ?? []), ...(e.tagNames ?? [])],
    attributes,
    protocols: { ...BASE_SCHEMA.protocols, ...e.protocols },
    strip: e.strip ?? BASE_SCHEMA.strip,
  };
}

// Browsers drop ASCII whitespace and control characters inside URL schemes ("java\tscript:").

const URL_NOISE = new RegExp(`[${[[0, 0x20], [0x7f, 0x9f], [0xad, 0xad], [0x200b, 0x200f], [0x2028, 0x2029], [0xfeff, 0xfeff]].map(([a, b]) => `${String.fromCharCode(a!)}-${String.fromCharCode(b!)}`).join("")}]`, "g");
const SAFE_IMAGE_DATA = /^data:image\/(?:png|gif|jpe?g|webp|avif|bmp|x-icon|svg\+xml)[;,]/;

/** True when a URL may be emitted. `image` allows `data:image/*` and `blob:` sources. */
export function isSafeUrl(value: string, kind: "link" | "image" = "link"): boolean {
  const v = value.replace(URL_NOISE, "").toLowerCase();
  const m = /^([a-z][a-z0-9+.-]*):/.exec(v);
  if (!m) return true;
  const scheme = m[1];
  if (scheme === "http" || scheme === "https") return true;
  if (kind === "link") return scheme === "mailto" || scheme === "tel";
  if (scheme === "blob") return true;
  return scheme === "data" && SAFE_IMAGE_DATA.test(v);
}

const URL_PROPS: Record<string, "link" | "image"> = {
  href: "link",
  src: "image",
  srcSet: "image",
  cite: "link",
  longDesc: "link",
  action: "link",
  formAction: "link",
  xLinkHref: "link",
  poster: "image",
  background: "image",
  data: "link",
  codeBase: "link",
  manifest: "link",
  ping: "link",
};

function cleanProperties(el: Element, props: Properties): void {
  for (const key of Object.keys(props)) {
    const kind = URL_PROPS[key];
    if (kind) {
      const value = props[key];
      const parts = key === "srcSet" ? String(value).split(",").map((s) => s.trim().split(/\s+/)[0] ?? "") : [String(value)];
      if (parts.some((p) => !isSafeUrl(p, el.tagName === "img" || el.tagName === "source" ? "image" : kind))) delete props[key];
    }
    if (/^on/i.test(key)) delete props[key];
  }
  if (typeof props.id === "string") props.id = props.id.replace(/^(user-content-)+/, "user-content-");
  if (el.tagName === "a" && typeof props.href === "string") {
    const external = /^[a-z][a-z0-9+.-]*:/i.test(props.href);
    if (external) props.rel = ["noopener", "noreferrer", "nofollow"];
  }
}

/** Second line of defense after the schema: URL schemes, handlers, footnote id prefixes, link rel. */
export function postSanitize(tree: Nodes): void {
  const walk = (node: Nodes) => {
    if (node.type === "element") cleanProperties(node, node.properties);
    if ("children" in node) for (const c of node.children) walk(c as Nodes);
  };
  walk(tree);
}

export function sanitizeTree(tree: Root, schema: Schema): Root {
  const out = sanitize(tree, schema) as Root;
  postSanitize(out);
  return out;
}
