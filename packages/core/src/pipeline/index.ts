import type { Nodes, PhrasingContent, Root, RootContent } from "mdast";
import { fromMarkdown, type Extension as FromExt } from "mdast-util-from-markdown";
import { toMarkdown, type Options as ToOptions } from "mdast-util-to-markdown";
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm";
import { mathFromMarkdown, mathToMarkdown } from "mdast-util-math";
import { mdxFromMarkdown, mdxToMarkdown } from "mdast-util-mdx";
import { frontmatterFromMarkdown, frontmatterToMarkdown } from "mdast-util-frontmatter";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";
import { mdxjs } from "micromark-extension-mdxjs";
import { frontmatter } from "micromark-extension-frontmatter";
import type { Extension as MicromarkExt } from "micromark-util-types";
import type { Diagnostic, MdxPipeline, ParseResult, PipelineOptions, SerializeOptions } from "../types.js";
import { diagnosticMessage } from "../diagnostic.js";
import "../mdast-ext.js";
import { calloutHandler, liftCallouts } from "./callouts.js";
import { chunkStarts, mergeChunks } from "./chunks.js";
import { collectDiagnostics } from "./diagnostics.js";
import { LineIndex } from "./positions.js";
import { hoistAttentionWhitespace, persianSafeHandlers, type ToExtension } from "./serialize.js";

export { LineIndex } from "./positions.js";
export { isIntrinsicJsx } from "./diagnostics.js";

export const DEFAULT_PIPELINE_OPTIONS: PipelineOptions = {
  format: "mdx",
  gfm: true,
  tables: true,
  taskLists: true,
  strikethrough: true,
  autolinks: true,
  math: true,
  frontmatter: true,
  callouts: true,
  mdx: true,
  rawHtml: true,
  allowEsm: false,
  allowExpressions: false,
  unknownComponents: true,
};

export function offsetToLineCol(source: string, offset: number): { line: number; column: number } {
  return new LineIndex(source).lineCol(offset);
}

interface ParseError {
  reason?: string;
  message?: string;
  place?:
    | { line?: number; column?: number; offset?: number }
    | { start?: { line?: number; column?: number; offset?: number }; end?: { line?: number; column?: number; offset?: number } };
}

type Point = { line?: number; column?: number; offset?: number } | undefined;

function pointOffset(p: Point, lines: LineIndex): number | undefined {
  if (!p) return undefined;
  if (typeof p.offset === "number") return p.offset;
  if (typeof p.line === "number") return lines.offset(p.line, p.column ?? 1);
  return undefined;
}

/**
 * Map a micromark/acorn/mdast-util-mdx-jsx exception to a source range.
 * `place` is a point (acorn, tokenizer) or a position (tag mismatches), and
 * some tag errors only carry the offending tag in the reason, `(3:1-3:7)`,
 * which is more precise than `place` (the enclosing paragraph), so it wins.
 */
export function syntaxErrorDiagnostic(error: unknown, source: string, lines = new LineIndex(source)): Diagnostic {
  const e = (error ?? {}) as ParseError;
  const reason = e.reason ?? e.message ?? String(error);
  let from: number | undefined;
  let to: number | undefined;

  if (e.place && "start" in e.place) {
    from = pointOffset(e.place.start, lines);
    to = pointOffset(e.place.end, lines);
  } else if (e.place) {
    from = pointOffset(e.place as Point, lines);
  }
  const inReason = /\((\d+):(\d+)-(\d+):(\d+)\)/.exec(reason);
  if (inReason) {
    const rFrom = lines.offset(Number(inReason[1]), Number(inReason[2]));
    const rTo = lines.offset(Number(inReason[3]), Number(inReason[4]));
    // Use the tag from the reason when `place` is missing or merely encloses it (a paragraph).
    if (from === undefined || to === undefined || (from <= rFrom && to >= rTo)) {
      from = rFrom;
      to = rTo;
    }
  }

  from = Math.max(0, Math.min(from ?? 0, source.length));
  if (to === undefined || to <= from) {
    // Point errors at end of file get the last character so editors can show them.
    if (from >= source.length && source.length > 0) from = source.length - 1;
    to = Math.min(source.length, from + 1);
  }
  const { line, column } = lines.lineCol(from);
  return {
    from,
    to,
    line,
    column,
    severity: "error",
    code: "mdx-syntax",
    message: diagnosticMessage("mdx-syntax", { detail: reason }),
    params: { detail: reason },
  };
}

/** Pipeline with additive helpers beyond the locked `MdxPipeline` contract. */
export interface RaastaPipeline extends MdxPipeline {
  /** Parse without collecting diagnostics or throwing; null on syntax error. */
  parseTree(source: string): Root | null;
}

export function createPipeline(partial: Partial<PipelineOptions> = {}): RaastaPipeline {
  const options: PipelineOptions = { ...DEFAULT_PIPELINE_OPTIONS, ...partial };
  if (options.format === "md") {
    options.mdx = false;
    options.allowEsm = false;
    options.allowExpressions = false;
  }

  const micromarkExts: MicromarkExt[] = [];
  const fromExts: FromExt[] = [];
  const toExts: NonNullable<ToOptions["extensions"]> = [];

  if (options.frontmatter) {
    micromarkExts.push(frontmatter(["yaml"]));
    fromExts.push(frontmatterFromMarkdown(["yaml"]));
    toExts.push(frontmatterToMarkdown(["yaml"]));
  }
  if (options.gfm) {
    micromarkExts.push(gfm());
    // The autolink-literal mdast extension also links URLs in text via a transform,
    // so turning autolinks off must drop it, not just its micromark constructs.
    fromExts.push(
      ...gfmFromMarkdown().filter((ext) => options.autolinks || !(ext.enter && "literalAutolink" in ext.enter)),
    );
    toExts.push(gfmToMarkdown());
    // GFM sub-features are toggled by disabling their micromark constructs by name.
    const disabled: string[] = [];
    if (!options.tables) disabled.push("table");
    if (!options.taskLists) disabled.push("tasklistCheck");
    if (!options.strikethrough) disabled.push("strikethrough");
    if (!options.autolinks) disabled.push("wwwAutolink", "protocolAutolink", "emailAutolink");
    if (disabled.length) micromarkExts.push({ disable: { null: disabled } });
  }
  if (options.math) {
    micromarkExts.push(math());
    fromExts.push(mathFromMarkdown());
    toExts.push(mathToMarkdown());
  }
  if (options.mdx) {
    micromarkExts.push(mdxjs());
    fromExts.push(...mdxFromMarkdown());
  }
  // Escaping follows the file format, not the parse flags: an .mdx file parsed
  // without JSX (customJsx off) must still serialize `{`/`<` escaped for the host's MDX compiler.
  if (options.format === "mdx") toExts.push(mdxToMarkdown());

  const handlers = persianSafeHandlers(toExts as ToExtension[], options.gfm && options.autolinks, {
    callout: calloutHandler,
  });

  const parseWhole = (source: string): Root =>
    fromMarkdown(source, { extensions: micromarkExts, mdastExtensions: fromExts });

  /** Parse to mdast (throws on syntax errors); large documents are parsed in chunks. */
  function parseMdast(source: string, lines: LineIndex): Root {
    const starts = chunkStarts(source, options.mdx);
    if (starts.length === 0) return parseWhole(source);
    const bounds = [0, ...starts, source.length];
    const parts: Array<{ tree: Root; offset: number }> = [];
    try {
      for (let i = 0; i < bounds.length - 1; i++) {
        parts.push({ tree: parseWhole(source.slice(bounds[i], bounds[i + 1])), offset: bounds[i]! });
      }
    } catch {
      // A chunk error may come from a boundary we misjudged; the whole parse is authoritative.
      return parseWhole(source);
    }
    return mergeChunks(parts, lines);
  }

  function parseTree(source: string): Root | null {
    const lines = new LineIndex(source);
    let tree: Root;
    try {
      tree = parseMdast(source, lines);
    } catch {
      return null;
    }
    if (options.callouts) liftCallouts(tree, source, lines);
    return tree;
  }

  function parse(source: string): ParseResult {
    const lines = new LineIndex(source);
    let tree: Root;
    try {
      tree = parseMdast(source, lines);
    } catch (error) {
      return { tree: null, ok: false, diagnostics: [syntaxErrorDiagnostic(error, source, lines)] };
    }
    if (options.callouts) liftCallouts(tree, source, lines);
    const diagnostics = collectDiagnostics(tree, options, lines);
    return { tree, diagnostics, ok: !diagnostics.some((d) => d.severity === "error") };
  }

  function serialize(tree: Root, opts: SerializeOptions = {}): string {
    return toMarkdown(hoistAttentionWhitespace(tree), {
      extensions: toExts,
      handlers,
      bullet: opts.bullet ?? "-",
      bulletOther: opts.bullet === "*" ? "-" : "*",
      emphasis: opts.emphasis ?? "*",
      strong: opts.strong ?? "*",
      fence: opts.fence ?? "`",
      fences: true,
      rule: "-",
      ruleRepetition: 3,
      ruleSpaces: false,
      listItemIndent: "one",
      incrementListMarker: true,
      setext: false,
      closeAtx: false,
      quote: '"',
      // MDX has no `<url>` autolinks; resource links parse everywhere.
      resourceLink: true,
    });
  }

  return {
    options,
    parse,
    parseTree,
    serialize,
    validate: (source) => parse(source).diagnostics,
  };
}

/**
 * Serialize a fragment: block nodes (or phrasing nodes, wrapped in a
 * paragraph) without the trailing newline. Used by engines for clipboard
 * text, inline islands and block-preserving serializers.
 */
export function serializeFragment(
  pipeline: MdxPipeline,
  nodes: RootContent[] | PhrasingContent[] | Nodes,
  opts?: SerializeOptions,
): string {
  const list = (Array.isArray(nodes) ? nodes : [nodes]) as Nodes[];
  if (list.length === 1 && list[0]!.type === "root") return pipeline.serialize(list[0] as Root, opts).replace(/\n$/, "");
  const phrasing = list.length > 0 && list.every((n) => PHRASING.has(n.type));
  const root: Root = {
    type: "root",
    children: phrasing ? [{ type: "paragraph", children: list as PhrasingContent[] }] : (list as RootContent[]),
  };
  return pipeline.serialize(root, opts).replace(/\n$/, "");
}

const PHRASING = new Set([
  "text",
  "emphasis",
  "strong",
  "delete",
  "inlineCode",
  "inlineMath",
  "break",
  "link",
  "linkReference",
  "image",
  "imageReference",
  "footnoteReference",
  "html",
  "mdxJsxTextElement",
  "mdxTextExpression",
]);
