import { Fragment, type Node as PMNode } from "prosemirror-model";
import { schema } from "../schema.js";
import { N } from "../schema-types.js";
import { mdastToDoc, mdastToFragment, rawDoc } from "./from-mdast.js";
import type { BridgeOptions, BridgeSourceMap } from "./types.js";

export { mdastToDoc, mdastToFragment, rawDoc } from "./from-mdast.js";
export { docToMdast, blockToMdast, inlineToMdast, pipelineSupportsCallout } from "./to-mdast.js";
export { docToMarkdown, serializeBlock, serializeFragment, serializeSlice } from "./serialize.js";
export { lineAtPos, blockStartLines, blockIndexAtLine, lineOfOffset, estimateLines } from "./lines.js";
export type { BridgeOptions, SourceMap, BridgeSourceMap, SourceRange } from "./types.js";

/** Parse a full document. A fatal parse error yields one raw island holding the whole source. */
export function parseDocument(source: string, options: BridgeOptions): { doc: PMNode; sourceMap: BridgeSourceMap; ok: boolean } {
  let tree = null;
  try {
    tree = options.pipeline.parse(source).tree;
  } catch {
    tree = null;
  }
  if (!tree) return { ...rawDoc(source), ok: false };
  try {
    return { ...mdastToDoc(tree, source, options), ok: true };
  } catch {
    return { ...rawDoc(source), ok: false };
  }
}

/** Markdown snippet → PM content. `inline` flattens a single paragraph into inline content. */
export function parseMarkdownFragment(markdown: string, options: BridgeOptions, opts: { inline?: boolean } = {}): Fragment {
  let tree = null;
  try {
    tree = options.pipeline.parse(markdown).tree;
  } catch {
    tree = null;
  }
  if (!tree) {
    if (opts.inline) return markdown ? Fragment.from(schema.text(markdown)) : Fragment.empty;
    return Fragment.from(N.raw_block.create({ format: "markdown" }, markdown ? schema.text(markdown) : null));
  }
  const fragment = mdastToFragment(tree, markdown, options);
  if (!opts.inline) return fragment;
  const inline: PMNode[] = [];
  fragment.forEach((block, _o, i) => {
    if (i > 0 && inline.length) inline.push(schema.text(" "));
    if (block.isTextblock) block.forEach((c) => inline.push(c));
    else if (block.textContent) inline.push(schema.text(block.textContent));
  });
  return Fragment.fromArray(inline);
}
