import type { Html, Nodes, Parents, Root, Yaml } from "mdast";
import type { MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import type { Position } from "unist";
import { diagnosticMessage, makeDiagnostic } from "../diagnostic.js";
import { readJsxProps } from "../jsx-props.js";
import type { Diagnostic, PipelineOptions } from "../types.js";
import { IMAGE_URL_ATTRIBUTES, isSafeUrl, srcsetUrls, URL_ATTRIBUTES, type UrlContext } from "../url.js";
import type { LineIndex } from "./positions.js";

/** Lowercase JSX names without a dot are HTML intrinsics; `<>` fragments are neutral. */
export function isIntrinsicJsx(name: string | null): boolean {
  return name !== null && /^[a-z]/.test(name) && !name.includes(".");
}

export function collectDiagnostics(tree: Root, options: PipelineOptions, lines: LineIndex): Diagnostic[] {
  const out: Diagnostic[] = [];
  const registry = options.registry;

  const rangeDiag = (from: number, to: number, severity: Diagnostic["severity"], code: Diagnostic["code"], params?: Record<string, string>) => {
    const s = lines.lineCol(from);
    const e = lines.lineCol(to);
    out.push(
      makeDiagnostic(
        { start: { ...s, offset: from }, end: { ...e, offset: to } },
        severity,
        code,
        params,
      ),
    );
  };

  const checkUrl = (url: string, context: UrlContext, position: Position | undefined) => {
    if (!isSafeUrl(url, context)) out.push(makeDiagnostic(position, "error", "unsafe-url", { url }));
  };

  const visitJsx = (node: MdxJsxFlowElement | MdxJsxTextElement) => {
    const name = node.name;
    const tag = openingTag(node, lines);
    const intrinsic = isIntrinsicJsx(name);
    const spec = name && !intrinsic ? registry?.get(name) : undefined;

    if (intrinsic && !options.rawHtml) {
      out.push(makeDiagnostic(tag, "warning", "raw-html-disallowed", { name: name! }));
    } else if (name && !intrinsic && !spec) {
      out.push(
        makeDiagnostic(tag, options.unknownComponents ? "warning" : "error", "unknown-component", { name }),
      );
    }

    const result = readJsxProps(node, spec, { allowExpressions: options.allowExpressions });
    out.push(...result.diagnostics);

    for (const attr of node.attributes) {
      if (attr.type !== "mdxJsxAttribute") continue;
      const lower = attr.name.toLowerCase();
      const urlish = URL_ATTRIBUTES.has(lower) || spec?.props?.[attr.name]?.type === "url";
      if (!urlish) continue;
      const value = Object.hasOwn(result.props, attr.name) ? result.props[attr.name] : undefined;
      if (typeof value !== "string") continue;
      const context: UrlContext = IMAGE_URL_ATTRIBUTES.has(lower) ? "image" : "link";
      const urls = lower === "srcset" ? srcsetUrls(value) : [value];
      for (const u of urls) checkUrl(u, context, attr.position ?? node.position);
    }
  };

  const visit = (node: Nodes) => {
    switch (node.type) {
      case "mdxjsEsm":
        if (!options.allowEsm) out.push(makeDiagnostic(node.position, "error", "esm-disallowed"));
        return;
      case "mdxFlowExpression":
      case "mdxTextExpression":
        if (!options.allowExpressions && !isCommentOnly(node)) {
          out.push(makeDiagnostic(node.position, "error", "expression-disallowed"));
        }
        return;
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement":
        visitJsx(node);
        break;
      case "html":
        if (!options.rawHtml) out.push(makeDiagnostic(node.position, "warning", "raw-html-disallowed"));
        scanHtmlUrls(node, rangeDiag);
        return;
      case "link":
      case "definition":
        checkUrl(node.url, "link", node.position);
        break;
      case "image":
        checkUrl(node.url, "image", node.position);
        return;
      case "yaml":
        checkYaml(node, out, lines);
        return;
    }
    if ("children" in node) for (const child of (node as Parents).children) visit(child as Nodes);
  };

  visit(tree);
  return out;
}

/**
 * Range of an element's opening tag: from its start to the first `>` after
 * the last attribute (attribute expressions may themselves contain `>`).
 */
function openingTag(node: MdxJsxFlowElement | MdxJsxTextElement, lines: LineIndex): Position | undefined {
  const pos = node.position;
  const start = pos?.start.offset;
  const end = pos?.end.offset;
  if (!pos || start === undefined || end === undefined) return pos;
  const after = node.attributes[node.attributes.length - 1]?.position?.end.offset ?? start + 1;
  const close = lines.source.indexOf(">", after);
  if (close === -1 || close >= end) return pos;
  return { start: pos.start, end: { ...lines.lineCol(close + 1), offset: close + 1 } };
}

/** `{/* comment *\/}` is the MDX comment idiom and executes nothing. */
function isCommentOnly(node: { value: string; data?: { estree?: unknown } }): boolean {
  const estree = node.data?.estree as { body?: unknown[] } | undefined;
  if (estree) return Array.isArray(estree.body) && estree.body.length === 0;
  return /^\s*(?:\/\*[\s\S]*?\*\/\s*)*$/.test(node.value);
}

const HTML_URL_ATTR_RE = /\b(href|src|srcset|action|formaction|poster|xlink:href|background|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;

function scanHtmlUrls(
  node: Html,
  report: (from: number, to: number, severity: Diagnostic["severity"], code: Diagnostic["code"], params?: Record<string, string>) => void,
): void {
  const base = node.position?.start.offset;
  if (base === undefined) return;
  HTML_URL_ATTR_RE.lastIndex = 0;
  for (let m = HTML_URL_ATTR_RE.exec(node.value); m; m = HTML_URL_ATTR_RE.exec(node.value)) {
    const attr = m[1]!.toLowerCase();
    const raw = decodeBasicEntities(m[2] ?? m[3] ?? m[4] ?? "");
    const context: UrlContext = IMAGE_URL_ATTRIBUTES.has(attr) ? "image" : "link";
    const urls = attr === "srcset" ? srcsetUrls(raw) : [raw];
    if (urls.some((u) => !isSafeUrl(u, context))) {
      report(base + m.index, base + m.index + m[0].length, "error", "unsafe-url", { url: raw });
    }
  }
}

/** Enough entity decoding to see through `java&#115;cript:` style obfuscation. */
function decodeBasicEntities(value: string): string {
  return value.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|(colon|tab|newline));?/g, (all, dec, hex, named) => {
    if (dec) return String.fromCodePoint(Math.min(Number(dec), 0x10ffff));
    if (hex) return String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
    return named === "colon" ? ":" : named === "tab" ? "\t" : named === "newline" ? "\n" : all;
  });
}

/* ------------------------------------------------------------------ */
/* Front matter                                                         */
/* ------------------------------------------------------------------ */

/**
 * Cheap structural YAML check (no YAML parser dependency). Flags only things
 * every YAML parser rejects or that are almost certainly typos: tab
 * indentation, unterminated quoted scalars, top-level lines that are neither
 * `key: value` nor list items, and duplicate top-level keys.
 */
function checkYaml(node: Yaml, out: Diagnostic[], lines: LineIndex): void {
  const start = node.position?.start.offset;
  if (start === undefined) return;
  // Content begins after the opening `---` line.
  const bodyStart = start + 4;
  const rows = node.value.split("\n");
  const seen = new Set<string>();
  let offset = bodyStart;
  let inBlockScalar = false;
  let blockIndent = 0;

  const report = (rowOffset: number, length: number, detail: string) => {
    const s = lines.lineCol(rowOffset);
    const e = lines.lineCol(rowOffset + length);
    out.push(
      makeDiagnostic(
        { start: { ...s, offset: rowOffset }, end: { ...e, offset: rowOffset + length } },
        "warning",
        "frontmatter-syntax",
        { detail },
        `${diagnosticMessage("frontmatter-syntax")}: ${detail}`,
      ),
    );
  };

  for (const row of rows) {
    const rowOffset = offset;
    offset += row.length + 1;
    const indent = /^[ \t]*/.exec(row)![0];
    const content = row.slice(indent.length);
    if (inBlockScalar) {
      if (content === "" || indent.length > blockIndent) continue;
      inBlockScalar = false;
    }
    if (content === "" || content.startsWith("#")) continue;
    if (indent.includes("\t")) {
      report(rowOffset, row.length, "tab indentation");
      continue;
    }
    if (indent.length === 0) {
      if (content === "---" || content === "...") continue;
      const kv = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#:"'[\]{},&*!|>%@`-][^:#]*?|-[^\s:#][^:#]*?)\s*:(?:\s+(.*)|$)/.exec(content);
      if (kv) {
        const key = kv[1]!;
        if (seen.has(key)) report(rowOffset, row.length, `duplicate key ${key}`);
        seen.add(key);
        const value = (kv[2] ?? "").trim();
        if (/^[|>][-+0-9]*\s*(#.*)?$/.test(value)) {
          inBlockScalar = true;
          blockIndent = 0;
        } else if (unterminatedQuote(value)) report(rowOffset, row.length, "unterminated quoted value");
        continue;
      }
      if (/^-(\s|$)/.test(content)) continue;
      report(rowOffset, row.length, "expected `key: value`");
      continue;
    }
    const nested = /^(?:-\s+)?[^\s:#][^:#]*?\s*:(?:\s+(.*)|$)/.exec(content);
    if (nested) {
      const value = (nested[1] ?? "").trim();
      if (/^[|>][-+0-9]*\s*(#.*)?$/.test(value)) {
        inBlockScalar = true;
        blockIndent = indent.length;
      } else if (unterminatedQuote(value)) report(rowOffset, row.length, "unterminated quoted value");
    }
  }
}

function unterminatedQuote(value: string): boolean {
  const q = value[0];
  if (q === '"') return !/^"(?:[^"\\]|\\.)*"\s*(#.*)?$/.test(value);
  if (q === "'") return !/^'(?:[^']|'')*'\s*(#.*)?$/.test(value);
  return false;
}
