import type { Link, Nodes, Parents, Root, Text } from "mdast";
import { createPipeline } from "./pipeline/index.js";
import { DEFAULT_PERSIAN_NORMALIZE, normalizePersianText, ZWNJ, type PersianNormalizeOptions } from "./persian.js";
import type { MdxPipeline } from "./types.js";

/**
 * Prose normalization that is safe at arbitrary cut points. `normalizePersianText`
 * strips ZWNJ at string edges, which is right for whole lines but would break
 * "word<ZWNJ>**suffix**" when the cut is a text node boundary, so edges are only
 * cleaned when the neighbouring source character is whitespace (or nothing).
 */
function normalizeSlice(
  text: string,
  options: PersianNormalizeOptions,
  edgeBefore: boolean,
  edgeAfter: boolean,
): string {
  const o = { ...DEFAULT_PERSIAN_NORMALIZE, ...options };
  let out = normalizePersianText(text, { ...o, cleanZwnj: false });
  if (o.cleanZwnj) {
    out = out.replace(/\u200c{2,}/g, ZWNJ).replace(/[ \t]+\u200c+|\u200c+(?=[ \t\r\n])/g, (m) => m.replace(/\u200c/g, ""));
    out = out.replace(/\n\u200c+/g, "\n");
    if (edgeBefore) out = out.replace(/^\u200c+/, "");
    if (edgeAfter) out = out.replace(/\u200c+$/, "");
  }
  return out;
}

const isEdgeChar = (c: string | undefined) => c === undefined || c === " " || c === "\t" || c === "\n" || c === "\r";
const BARE_URL_RE = /\b(?:(?:https?|ftps?):\/\/|www\.|mailto:)[^\s<>()[\]"'«»،؛]+/gi;
const URL_LITERAL_RE = /^(?:(?:https?|ftps?):\/\/|www\.|mailto:|tel:)\S+$/i;

function safeDecodeURI(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

/**
 * Normalize prose text while keeping inline bare URLs intact (covers hosts
 * with `autolinks: false` or URLs abutting punctuation).
 */
function normalizeProseWithUrls(
  text: string,
  options: PersianNormalizeOptions,
  edgeBefore: boolean,
  edgeAfter: boolean,
): string {
  if (!/(?:https?|ftps?):\/\/|www\.|mailto:/i.test(text)) {
    return normalizeSlice(text, options, edgeBefore, edgeAfter);
  }
  let out = "";
  let last = 0;
  BARE_URL_RE.lastIndex = 0;
  for (let m = BARE_URL_RE.exec(text); m; m = BARE_URL_RE.exec(text)) {
    const start = m.index;
    const end = start + m[0].length;
    if (start > last) {
      out += normalizeSlice(
        text.slice(last, start),
        options,
        last === 0 ? edgeBefore : isEdgeChar(text[last - 1]),
        isEdgeChar(text[start]),
      );
    }
    out += m[0];
    last = end;
  }
  if (last < text.length) {
    out += normalizeSlice(text.slice(last), options, last === 0 ? edgeBefore : isEdgeChar(text[last - 1]), edgeAfter);
  }
  return out;
}

/** A link whose visible text *is* a URL keeps its text verbatim (including percent-decoded Arabic URLs). */
function isUrlText(link: Link): boolean {
  const t = link.children.length === 1 ? link.children[0] : undefined;
  if (t?.type !== "text") return false;
  if (URL_LITERAL_RE.test(t.value.trim())) return true;
  const decoded = safeDecodeURI(link.url);
  return (
    t.value === link.url ||
    t.value === decoded ||
    "http://" + t.value === link.url ||
    "http://" + t.value === decoded ||
    "https://" + t.value === link.url ||
    "https://" + t.value === decoded ||
    "mailto:" + t.value === link.url ||
    "mailto:" + t.value === decoded
  );
}

/** Visit prose `text` nodes; `cb` receives the node and its parent. */
function eachProseText(
  tree: Root,
  cb: (node: Text, parent: Parents, index: number) => void,
  { preserveReferenceLabels = false } = {},
): void {
  const walk = (parent: Parents) => {
    if (parent.type === "link" && isUrlText(parent)) return;
    // In shortcut and collapsed references, rewriting the link text also changes its identifier.
    if (preserveReferenceLabels && parent.type === "linkReference" && parent.referenceType !== "full") return;
    const children = parent.children as Nodes[];
    for (let i = 0; i < children.length; i++) {
      const child = children[i]!;
      if (child.type === "text") cb(child, parent, i);
      else if ("children" in child) walk(child as Parents);
    }
  };
  walk(tree);
}

const RAW_OPTIONS_CACHE = new WeakMap<MdxPipeline, MdxPipeline>();

/** Same syntax as the caller's pipeline, minus callout lifting so callout titles stay text nodes. */
function rawPipeline(pipeline: MdxPipeline): MdxPipeline {
  let p = RAW_OPTIONS_CACHE.get(pipeline);
  if (!p) {
    p = pipeline.options.callouts ? createPipeline({ ...pipeline.options, callouts: false }) : pipeline;
    RAW_OPTIONS_CACHE.set(pipeline, p);
  }
  return p;
}

/**
 * Normalize Persian prose inside Markdown/MDX source while leaving code,
 * inline code, math, URLs, link destinations, HTML/JSX (tags and attribute
 * values), expressions and front matter byte-identical.
 *
 * Only source ranges of prose `text` nodes are rewritten, so markup and
 * escapes are untouched. If the source does not parse (broken MDX), a
 * conservative regex pass protects the usual islands instead.
 */
export function normalizeMarkdownSource(
  source: string,
  pipeline: MdxPipeline,
  options: PersianNormalizeOptions = {},
): string {
  const p = rawPipeline(pipeline);
  const tree =
    "parseTree" in p && typeof p.parseTree === "function"
      ? (p.parseTree as (s: string) => Root | null)(source)
      : p.parse(source).tree;
  if (!tree) return normalizePlainMarkdown(source, options);

  const ranges: Array<[number, number]> = [];
  eachProseText(
    tree,
    (node) => {
      const s = node.position?.start.offset;
      const e = node.position?.end.offset;
      if (s !== undefined && e !== undefined && e > s) ranges.push([s, e]);
    },
    { preserveReferenceLabels: true },
  );
  ranges.sort((a, b) => a[0] - b[0]);

  let out = "";
  let last = 0;
  for (const [s, e] of ranges) {
    if (s < last) continue;
    out += source.slice(last, s);
    out += normalizeProseWithUrls(source.slice(s, e), options, isEdgeChar(source[s - 1]), isEdgeChar(source[e]));
    last = e;
  }
  return out + source.slice(last);
}

/** In-place normalization of prose `text` nodes of an mdast tree (same exclusions as above). */
export function normalizeMdastText(tree: Root, options: PersianNormalizeOptions = {}): void {
  eachProseText(tree, (node, parent, index) => {
    const siblings = parent.children as Nodes[];
    const prev = siblings[index - 1];
    const next = siblings[index + 1];
    const edgeBefore = !prev || prev.type === "break";
    const edgeAfter = !next || next.type === "break";
    node.value = normalizeProseWithUrls(node.value, options, edgeBefore, edgeAfter);
  });
}

/**
 * Normalize pasted text. Text pasted into code (fences, inline code, math,
 * raw islands) is returned untouched; anything else is treated as Markdown
 * so code spans, URLs and JSX attributes inside it are protected too.
 */
export function normalizePastedText(
  text: string,
  pipeline: MdxPipeline,
  options: PersianNormalizeOptions = {},
  context: { inCode: boolean } = { inCode: false },
): string {
  if (context.inCode) return text;
  return normalizeMarkdownSource(text, pipeline, options);
}

/* ------------------------------------------------------------------ */
/* Fallback for sources that do not parse                               */
/* ------------------------------------------------------------------ */

const PROTECTED_RE = new RegExp(
  [
    "^---\\r?\\n[\\s\\S]*?\\r?\\n(?:---|\\.\\.\\.)[ \\t]*(?=\\r?\\n|$)", // front matter (only at start, see below)
    "^[ \\t]*(`{3,}|~{3,})[^\\n]*\\n[\\s\\S]*?(?:\\n[ \\t]*\\1[`~]*[ \\t]*(?=\\n|$)|$(?![\\s\\S]))", // fenced code
    "^[ \\t]*\\$\\$[\\s\\S]*?\\$\\$", // math block
    "^(?:import|export)\\b[^\\n]*", // ESM line
    "(`+)[^`]*?\\2", // inline code
    "\\$[^$\\n]+\\$", // inline math
    "\\]\\([^)]*\\)", // link destination
    "\\b(?:https?:\\/\\/|www\\.|mailto:)[^\\s<>()\\[\\]]+", // bare URL
    "<[A-Za-z\\/!][^>]*>", // tags (incl. multi-line JSX tags)
    "\\{[^{}]*\\}", // expressions
  ].join("|"),
  "gm",
);

function normalizePlainMarkdown(source: string, options: PersianNormalizeOptions): string {
  let out = "";
  let last = 0;
  PROTECTED_RE.lastIndex = 0;
  for (let m = PROTECTED_RE.exec(source); m; m = PROTECTED_RE.exec(source)) {
    if (m[0].length === 0) {
      PROTECTED_RE.lastIndex++;
      continue;
    }
    // Front matter only counts at the very start of the document.
    if (m[0].startsWith("---") && m.index !== 0 && !m[1]) {
      PROTECTED_RE.lastIndex = m.index + 3;
      continue;
    }
    out += normalizeSlice(source.slice(last, m.index), options, isEdgeChar(source[last - 1]), isEdgeChar(source[m.index]));
    out += m[0];
    last = m.index + m[0].length;
  }
  return out + normalizeSlice(source.slice(last), options, isEdgeChar(source[last - 1]), true);
}
