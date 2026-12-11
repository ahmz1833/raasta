import type { MarkType, NodeType } from "prosemirror-model";
import { schema } from "./schema.js";

export type NodeName =
  | "doc" | "paragraph" | "heading" | "blockquote" | "callout" | "horizontal_rule" | "code_block" | "math_block"
  | "raw_block" | "frontmatter" | "component_block" | "bullet_list" | "ordered_list" | "list_item" | "table"
  | "table_row" | "table_cell" | "table_header" | "text" | "image" | "hard_break" | "math_inline" | "raw_inline"
  | "component_inline";
export type MarkName = "link" | "em" | "strong" | "strike" | "code";

/** Typed views of the locked schema's node/mark types (the schema is built from string-keyed specs). */
export const N = schema.nodes as unknown as Record<NodeName, NodeType>;
export const M = schema.marks as unknown as Record<MarkName, MarkType>;
