import { PluginKey, type EditorState, type Transaction } from "prosemirror-state";
import type { Mark, MarkType, Node as PMNode, NodeType, ResolvedPos, Schema } from "prosemirror-model";
import type { FeatureFlags } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";

/** Meta key used by `reconfigureTransaction` to make every UX plugin re-read live options. */
export const uxRefreshKey = new PluginKey("rst-ux-refresh");

export const features = (ctx: WysiwygPluginContext): FeatureFlags => ctx.getOptions().features;

export interface NodeTypes {
  doc: NodeType;
  paragraph: NodeType;
  heading: NodeType;
  blockquote: NodeType;
  callout: NodeType;
  horizontal_rule: NodeType;
  code_block: NodeType;
  math_block: NodeType;
  raw_block: NodeType;
  frontmatter: NodeType;
  component_block: NodeType;
  bullet_list: NodeType;
  ordered_list: NodeType;
  list_item: NodeType;
  table: NodeType;
  table_row: NodeType;
  table_cell: NodeType;
  table_header: NodeType;
  text: NodeType;
  image: NodeType;
  hard_break: NodeType;
  math_inline: NodeType;
  raw_inline: NodeType;
  component_inline: NodeType;
  link: MarkType;
  em: MarkType;
  strong: MarkType;
  strike: MarkType;
  code: MarkType;
}

const typeCache = new WeakMap<Schema, NodeTypes>();

/** Non-null accessors for the locked schema's node and mark types. */
export function types(schema: Schema): NodeTypes {
  let t = typeCache.get(schema);
  if (!t) {
    const n = (name: string) => {
      const type = schema.nodes[name];
      if (!type) throw new Error(`[raasta] schema lacks node "${name}"`);
      return type;
    };
    const m = (name: string) => {
      const type = schema.marks[name];
      if (!type) throw new Error(`[raasta] schema lacks mark "${name}"`);
      return type;
    };
    t = {
      doc: n("doc"),
      paragraph: n("paragraph"),
      heading: n("heading"),
      blockquote: n("blockquote"),
      callout: n("callout"),
      horizontal_rule: n("horizontal_rule"),
      code_block: n("code_block"),
      math_block: n("math_block"),
      raw_block: n("raw_block"),
      frontmatter: n("frontmatter"),
      component_block: n("component_block"),
      bullet_list: n("bullet_list"),
      ordered_list: n("ordered_list"),
      list_item: n("list_item"),
      table: n("table"),
      table_row: n("table_row"),
      table_cell: n("table_cell"),
      table_header: n("table_header"),
      text: n("text"),
      image: n("image"),
      hard_break: n("hard_break"),
      math_inline: n("math_inline"),
      raw_inline: n("raw_inline"),
      component_inline: n("component_inline"),
      link: m("link"),
      em: m("em"),
      strong: m("strong"),
      strike: m("strike"),
      code: m("code"),
    };
    typeCache.set(schema, t);
  }
  return t;
}

export interface FoundNode {
  node: PMNode;
  pos: number;
  depth: number;
}

export function findParent($pos: ResolvedPos, pred: (node: PMNode) => boolean): FoundNode | null {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    if (pred(node)) return { node, pos: $pos.before(d), depth: d };
  }
  return null;
}

export interface Range {
  from: number;
  to: number;
}

/**
 * Ranges touched by a transaction, in the coordinates of its final document.
 * Mark and attribute steps have empty step maps, so positions are read from
 * the steps themselves rather than from `StepMap.forEach`.
 */
export function changedRanges(tr: Transaction): Range[] {
  const out: Range[] = [];
  const maps = tr.mapping.maps;
  tr.steps.forEach((step, i) => {
    const s = step as unknown as { from?: number; to?: number; pos?: number };
    let from: number;
    let to: number;
    if (typeof s.from === "number" && typeof s.to === "number") {
      from = s.from;
      to = s.to;
    } else if (typeof s.pos === "number") {
      from = s.pos;
      to = s.pos + 1;
    } else {
      from = 0;
      to = tr.docs[i]?.content.size ?? 0;
    }
    for (let j = i; j < maps.length; j++) {
      from = maps[j]!.map(from, -1);
      to = maps[j]!.map(to, 1);
    }
    out.push({ from: Math.min(from, to), to: Math.max(from, to) });
  });
  out.sort((a, b) => a.from - b.from);
  const merged: Range[] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
    else merged.push({ ...r });
  }
  return merged;
}

export function intersects(ranges: Range[], from: number, to: number): boolean {
  for (const r of ranges) if (r.from <= to && r.to >= from) return true;
  return false;
}

export function markActive(state: EditorState, type: MarkType): boolean {
  const { from, $from, to, empty } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks || $from.marks());
  let found = false;
  state.selection.ranges.forEach((r) => {
    if (!found) found = state.doc.rangeHasMark(r.$from.pos, r.$to.pos, type);
  });
  return found || state.doc.rangeHasMark(from, to, type);
}

/** Inside a code-ish node or inline code mark: Markdown shortcuts must not fire there. */
export function inCodeContext(state: EditorState, pos = state.selection.from): boolean {
  const $pos = state.doc.resolve(pos);
  if ($pos.parent.type.spec.code) return true;
  const marks: readonly Mark[] = state.storedMarks ?? $pos.marks();
  return marks.some((m) => m.type.spec.code);
}

export function charBefore(state: EditorState, pos: number): string {
  const $pos = state.doc.resolve(pos);
  if ($pos.parentOffset === 0) return "";
  return state.doc.textBetween(pos - 1, pos, "\n", "￼");
}

export function charAfter(state: EditorState, pos: number): string {
  const $pos = state.doc.resolve(pos);
  if ($pos.parentOffset >= $pos.parent.content.size) return "";
  return state.doc.textBetween(pos, pos + 1, "\n", "￼");
}

const SAFE_PROTOCOL = /^(?:https?|mailto|tel|ftp|ftps|sms|xmpp|irc|ircs):/i;

/**
 * Link / image URL guard. Relative URLs and anchors are allowed; schemes outside
 * a small allowlist (notably `javascript:`, `vbscript:`, `data:`) are rejected.
 * Control characters and whitespace inside the scheme are stripped first because
 * browsers ignore them (`java\tscript:`).
 */
export function isSafeUrl(raw: string, opts: { image?: boolean } = {}): boolean {
  const url = raw.trim();
  if (!url) return false;
  const compact = url.replace(/[\u0000- \u007f-\u009f]+/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
  if (!scheme) return true;
  if (SAFE_PROTOCOL.test(compact)) return true;
  if (opts.image && /^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(compact)) return true;
  return false;
}

/** Normalize text for fuzzy search across Persian/Arabic/Latin spellings. */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, "")
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/[\u064a\u0649]/g, "\u06cc")
    .replace(/\u0643/g, "\u06a9")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627")
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse Persian, Arabic-Indic and Latin digits. */
export function parseDigits(text: string): number {
  return Number(normalizeSearch(text));
}

export function editable(view: { editable: boolean }, ctx: WysiwygPluginContext): boolean {
  return view.editable && !ctx.getOptions().readOnly;
}

/**
 * Components are an MDX concept: hidden in plain-Markdown documents
 * (`options.format === "md"`, added by core) and when `customJsx` is off.
 */
export function componentsEnabled(ctx: WysiwygPluginContext): boolean {
  const o = ctx.getOptions() as ReturnType<WysiwygPluginContext["getOptions"]> & { format?: string };
  return o.format !== "md" && o.features.customJsx;
}
