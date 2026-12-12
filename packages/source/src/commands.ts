import {
  ChangeSet,
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type SelectionRange,
  type TransactionSpec,
} from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import {
  ZWNJ,
  applyLineDirectionMark,
  blockPrefixLength,
  detectLineDirection,
  leadingDirMark,
  nextDirectionOverride,
  type BlockDirection,
  type CommandArgs,
  type CommandId,
  type ComponentRegistry,
  type FeatureFlags,
  type PropValue,
} from "@raasta/core";
import { baseDirection } from "./bidi.js";
import { VERBATIM_BLOCKS } from "./language.js";
import {
  fenceFor,
  formatJsxAttributes,
  headingLevel,
  isBlank,
  listKind,
  parsePrefix,
  selectedLines,
  type ListKind,
} from "./markup.js";
import { enclosing, treeUpTo } from "./syntax.js";
import { tableCommand, inTable } from "./table.js";

export interface CommandEnv {
  t(key: string, params?: Record<string, string | number>): string;
  features: FeatureFlags;
  registry: ComponentRegistry;
}

/** A pure Markdown transformation: returns the transaction to dispatch, or null when not applicable. */
export type SourceCommand<A = unknown> = (state: EditorState, args: A | undefined, env: CommandEnv) => TransactionSpec | null;

const userEvent = "input.format";

/* ------------------------------------------------------------------ */
/* Inline marks                                                         */
/* ------------------------------------------------------------------ */

type InlineKind = "bold" | "italic" | "strike" | "code" | "inlineMath";

const INLINE: Record<InlineKind, { marker: string; node: string; mark: string }> = {
  bold: { marker: "**", node: "StrongEmphasis", mark: "EmphasisMark" },
  italic: { marker: "*", node: "Emphasis", mark: "EmphasisMark" },
  strike: { marker: "~~", node: "Strikethrough", mark: "StrikethroughMark" },
  code: { marker: "`", node: "InlineCode", mark: "CodeMark" },
  inlineMath: { marker: "$", node: "InlineMath", mark: "MathMark" },
};

function markChildren(node: SyntaxNode, mark: string): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === mark) out.push(c);
  return out;
}

function mapRange(range: SelectionRange, changes: ChangeSet): SelectionRange {
  if (range.empty) return EditorSelection.cursor(changes.mapPos(range.head, -1));
  const anchorAssoc = range.anchor < range.head ? 1 : -1;
  return EditorSelection.range(changes.mapPos(range.anchor, anchorAssoc), changes.mapPos(range.head, -anchorAssoc));
}

function markersFor(kind: InlineKind, text: string): [string, string] {
  if (kind !== "code") return [INLINE[kind].marker, INLINE[kind].marker];
  let longest = 0;
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  const fence = "`".repeat(longest + 1);
  // A code span that starts or ends with a backtick needs padding spaces.
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return [fence + pad, pad + fence];
}

function wrapSegment(state: EditorState, from: number, to: number, kind: InlineKind, changes: ChangeSpec[]): [number, number] {
  let a = from;
  let b = to;
  // Emphasis delimiters next to whitespace don't flank, so keep spaces outside.
  while (a < b && /\s/.test(state.sliceDoc(a, a + 1))) a++;
  while (b > a && /\s/.test(state.sliceDoc(b - 1, b))) b--;
  if (a === b) return [from, to];
  const [open, close] = markersFor(kind, state.sliceDoc(a, b));
  changes.push({ from: a, insert: open }, { from: b, insert: close });
  return [a, b];
}

export function toggleInline(state: EditorState, kind: InlineKind): TransactionSpec {
  const spec = INLINE[kind];
  const tree = treeUpTo(state, state.selection.main.to);
  const result = state.changeByRange((range) => {
    const node = enclosing(tree, range.from, range.to, spec.node);
    if (node) {
      const marks = markChildren(node, spec.mark);
      const open = marks[0];
      const close = marks[marks.length - 1];
      if (open && close && open !== close) {
        const cs = state.changes([
          { from: open.from, to: open.to },
          { from: close.from, to: close.to },
        ]);
        return { changes: cs, range: mapRange(range, cs) };
      }
    }
    const m = spec.marker;
    if (!range.empty) {
      const before = state.sliceDoc(range.from - m.length, range.from);
      const after = state.sliceDoc(range.to, range.to + m.length);
      const outer = state.sliceDoc(range.from - m.length - 1, range.from - m.length);
      if (before === m && after === m && (m.length > 1 || outer !== m)) {
        const cs = state.changes([
          { from: range.from - m.length, to: range.from },
          { from: range.to, to: range.to + m.length },
        ]);
        return { changes: cs, range: mapRange(range, cs) };
      }
    }
    if (range.empty) {
      return {
        changes: { from: range.from, insert: m + m },
        range: EditorSelection.cursor(range.from + m.length),
      };
    }
    const changes: ChangeSpec[] = [];
    const firstLine = state.doc.lineAt(range.from);
    const lastLine = state.doc.lineAt(range.to);
    let inner: [number, number] = [range.from, range.to];
    if (firstLine.number === lastLine.number) {
      inner = wrapSegment(state, range.from, range.to, kind, changes);
    } else {
      for (let n = firstLine.number; n <= lastLine.number; n++) {
        const line = state.doc.line(n);
        const from = Math.max(range.from, line.from + parsePrefix(line.text).end);
        const to = Math.min(range.to, line.to);
        if (to > from) wrapSegment(state, from, to, kind, changes);
      }
    }
    const cs = state.changes(changes);
    const start = cs.mapPos(inner[0], 1);
    const end = cs.mapPos(inner[1], -1);
    return {
      changes: cs,
      range: range.anchor > range.head ? EditorSelection.range(end, start) : EditorSelection.range(start, end),
    };
  });
  return { ...result, userEvent, scrollIntoView: true };
}

/* ------------------------------------------------------------------ */
/* Links & images                                                       */
/* ------------------------------------------------------------------ */

function linkParts(node: SyntaxNode): { textFrom: number; textTo: number } | null {
  const marks = markChildren(node, "LinkMark");
  if (marks.length < 2) return null;
  return { textFrom: marks[0]!.to, textTo: marks[1]!.from };
}

export const linkCommand: SourceCommand<CommandArgs["link"]> = (state, args, env) => {
  const tree = treeUpTo(state, state.selection.main.to);
  const range = state.selection.main;
  const existing = enclosing(tree, range.from, range.to, "Link");
  if (existing && !args?.href) {
    const parts = linkParts(existing);
    if (!parts) return null;
    const cs = state.changes([
      { from: existing.from, to: parts.textFrom },
      { from: parts.textTo, to: existing.to },
    ]);
    return { changes: cs, selection: EditorSelection.single(cs.mapPos(parts.textFrom, 1), cs.mapPos(parts.textTo, -1)), userEvent };
  }
  const text = state.sliceDoc(range.from, range.to) || env.t("link.text");
  const href = args?.href ?? "https://";
  const title = args?.title ? ` "${args.title.replace(/"/g, '\\"')}"` : "";
  const insert = `[${text}](${href}${title})`;
  const urlFrom = range.from + text.length + 3;
  const selection = args?.href
    ? EditorSelection.cursor(range.from + insert.length)
    : EditorSelection.single(urlFrom, urlFrom + href.length);
  return { changes: { from: range.from, to: range.to, insert }, selection, userEvent, scrollIntoView: true };
};

export function imageMarkdown(ref: { src: string; alt?: string; title?: string }): string {
  const title = ref.title ? ` "${ref.title.replace(/"/g, '\\"')}"` : "";
  const alt = (ref.alt ?? "").replace(/[[\]]/g, "\\$&");
  return `![${alt}](${encodeDestination(ref.src)}${title})`;
}

function encodeDestination(src: string): string {
  return /[\s()<>]/.test(src) ? `<${src.replace(/[<>]/g, encodeURIComponent)}>` : src;
}

export const imageCommand: SourceCommand<CommandArgs["image"]> = (state, args) => {
  const range = state.selection.main;
  const selected = state.sliceDoc(range.from, range.to);
  if (args?.src) {
    const insert = imageMarkdown({ src: args.src, alt: args.alt ?? selected, title: args.title });
    return { changes: { from: range.from, to: range.to, insert }, selection: EditorSelection.cursor(range.from + insert.length), userEvent };
  }
  const alt = args?.alt ?? selected;
  const insert = `![${alt}](url)`;
  const urlFrom = range.from + alt.length + 4;
  return { changes: { from: range.from, to: range.to, insert }, selection: EditorSelection.single(urlFrom, urlFrom + 3), userEvent };
};

/* ------------------------------------------------------------------ */
/* Line prefixes: headings, lists, quotes                               */
/* ------------------------------------------------------------------ */

function prefixChanges(state: EditorState, edit: (text: string, index: number) => { from: number; to: number; insert: string } | null): TransactionSpec | null {
  const changes: ChangeSpec[] = [];
  selectedLines(state).forEach((line, i) => {
    const c = edit(line.text, i);
    if (c && (c.to > c.from || c.insert)) changes.push({ from: line.from + c.from, to: line.from + c.to, insert: c.insert });
  });
  if (!changes.length) return null;
  const cs = state.changes(changes);
  return { changes: cs, selection: state.selection.map(cs, 1), userEvent, scrollIntoView: true };
}

export function headingCommand(state: EditorState, level: number): TransactionSpec | null {
  const lines = selectedLines(state).filter((l) => !isBlank(l.text));
  const all = lines.length > 0 && lines.every((l) => headingLevel(parsePrefix(l.text)) === level);
  return prefixChanges(state, (text) => {
    if (isBlank(text) && lines.length) return null;
    const p = parsePrefix(text);
    const at = p.end - p.heading.length;
    if (all) return { from: at, to: p.end, insert: "" };
    return { from: at, to: p.end, insert: "#".repeat(level) + " " };
  });
}

export function paragraphCommand(state: EditorState): TransactionSpec | null {
  const lines = selectedLines(state);
  const hasHeading = lines.some((l) => parsePrefix(l.text).heading);
  return prefixChanges(state, (text) => {
    const p = parsePrefix(text);
    if (hasHeading) return p.heading ? { from: p.end - p.heading.length, to: p.end, insert: "" } : null;
    if (!p.list) return null;
    const at = p.indent.length + p.quote.length + p.inner.length;
    return { from: at, to: at + p.list.length + p.task.length, insert: "" };
  });
}

export function listCommand(state: EditorState, kind: Exclude<ListKind, null>): TransactionSpec | null {
  const lines = selectedLines(state);
  const content = lines.filter((l) => !isBlank(l.text));
  const all = content.length > 0 && content.every((l) => listKind(parsePrefix(l.text)) === kind);
  let n = 0;
  if (kind === "ordered" && !all && lines[0] && lines[0].number > 1) {
    const prev = parsePrefix(state.doc.line(lines[0].number - 1).text);
    if (listKind(prev) === "ordered") n = parseInt(prev.list, 10);
  }
  return prefixChanges(state, (text) => {
    if (isBlank(text) && content.length) return null;
    const p = parsePrefix(text);
    const at = p.indent.length + p.quote.length + p.inner.length;
    const to = at + p.list.length + p.task.length + p.heading.length;
    if (all) return { from: at, to: at + p.list.length + p.task.length, insert: "" };
    const marker = kind === "bullet" ? "- " : kind === "task" ? "- [ ] " : `${++n}. `;
    return { from: at, to, insert: marker };
  });
}

export function blockquoteCommand(state: EditorState): TransactionSpec | null {
  const lines = selectedLines(state);
  const content = lines.filter((l) => !isBlank(l.text));
  const all = content.length > 0 && content.every((l) => parsePrefix(l.text).quote);
  return prefixChanges(state, (text) => {
    const p = parsePrefix(text);
    const at = p.indent.length;
    if (all) {
      if (!p.quote) return null;
      const one = /^>[ \t]?/.exec(p.quote)![0];
      return { from: at, to: at + one.length, insert: "" };
    }
    return { from: at, to: at, insert: isBlank(text) ? ">" : "> " };
  });
}

const CALLOUT_HEAD = /^([ \t]*>[ \t]?)\[!(\w+)\]([+-]?)/;

export function calloutCommand(state: EditorState, kind = "note"): TransactionSpec | null {
  const doc = state.doc;
  const range = state.selection.main;
  const cur = doc.lineAt(range.head);
  if (range.empty && isBlank(cur.text)) {
    const insert = `> [!${kind}] `;
    return {
      changes: { from: cur.from, to: cur.to, insert },
      selection: EditorSelection.cursor(cur.from + insert.length),
      userEvent,
    };
  }
  // Inside an existing quote: find its first line to change or remove the callout header.
  if (parsePrefix(cur.text).quote) {
    let first = cur.number;
    while (first > 1 && parsePrefix(doc.line(first - 1).text).quote) first--;
    const head = doc.line(first);
    const m = CALLOUT_HEAD.exec(head.text);
    if (m) {
      const kindFrom = head.from + m[1]!.length + 2;
      if (m[2]!.toLowerCase() !== kind.toLowerCase()) {
        return { changes: { from: kindFrom, to: kindFrom + m[2]!.length, insert: kind }, userEvent };
      }
      // Same kind: unwrap the whole callout.
      let last = cur.number;
      while (last < doc.lines && parsePrefix(doc.line(last + 1).text).quote) last++;
      const changes: ChangeSpec[] = [];
      const headRest = head.text.slice(m[0].length).trim();
      if (headRest) changes.push({ from: head.from, to: head.to, insert: headRest });
      else changes.push({ from: head.from, to: Math.min(head.to + 1, doc.length) });
      for (let n = first + 1; n <= last; n++) {
        const line = doc.line(n);
        const q = /^([ \t]*)>[ \t]?/.exec(line.text)!;
        changes.push({ from: line.from + q[1]!.length, to: line.from + q[0].length });
      }
      const cs = state.changes(changes);
      return { changes: cs, selection: state.selection.map(cs), userEvent };
    }
  }
  const lines = selectedLines(state);
  const first = lines[0]!;
  const indent = /^[ \t]*/.exec(first.text)![0];
  const changes: ChangeSpec[] = [{ from: first.from + indent.length, insert: `> [!${kind}]\n${indent}` }];
  for (const line of lines) {
    const at = line.from + /^[ \t]*/.exec(line.text)![0].length;
    changes.push({ from: at, insert: isBlank(line.text) ? ">" : "> " });
  }
  const cs = state.changes(changes);
  return { changes: cs, selection: state.selection.map(cs, 1), userEvent, scrollIntoView: true };
}

/* ------------------------------------------------------------------ */
/* Block insertion                                                      */
/* ------------------------------------------------------------------ */

/**
 * Insert a block at the main selection, making sure it is separated from
 * surrounding paragraphs by blank lines. `select` is relative to `block`.
 */
export function insertBlock(state: EditorState, block: string, select?: [number, number]): TransactionSpec {
  const doc = state.doc;
  const range = state.selection.main;
  let from = range.from;
  let to = range.to;
  const startLine = doc.lineAt(from);
  const endLine = doc.lineAt(to);
  let lead = "";
  let trail = "";
  if (isBlank(state.sliceDoc(startLine.from, from))) {
    from = startLine.from;
    if (startLine.number > 1 && !isBlank(doc.line(startLine.number - 1).text)) lead = "\n";
  } else lead = "\n\n";
  if (isBlank(state.sliceDoc(to, endLine.to))) {
    to = endLine.to;
    if (endLine.number < doc.lines && !isBlank(doc.line(endLine.number + 1).text)) trail = "\n";
  } else trail = "\n\n";
  // When the block replaces a whole blank line we keep its line break.
  if (lead === "\n\n" && from === to && to === endLine.to && endLine.number === doc.lines) trail = "";
  // CodeMirror only splits on the configured separator in CRLF documents.
  const insert = (lead + block + trail).replace(/\r\n?|\n/g, state.lineBreak);
  const base = from + lead.length;
  const [a, b] = select ?? [block.length, block.length];
  return {
    changes: { from, to, insert },
    selection: EditorSelection.single(base + a, base + b),
    userEvent,
    scrollIntoView: true,
  };
}

function fencedToggle(state: EditorState, nodeName: "FencedCode" | "MathBlock", fenceChar: "`" | "$", lang?: string): TransactionSpec | null {
  const doc = state.doc;
  const range = state.selection.main;
  const tree = treeUpTo(state, range.to);
  const node = enclosing(tree, range.from, range.to, nodeName);
  if (node) {
    const open = doc.lineAt(node.from);
    const close = doc.lineAt(node.to);
    if (lang !== undefined && nodeName === "FencedCode") {
      const info = /^([ \t>]*)(`{3,}|~{3,})(.*)$/.exec(open.text);
      if (info && info[3]!.trim() !== lang) {
        const at = open.from + info[1]!.length + info[2]!.length;
        return { changes: { from: at, to: open.to, insert: lang }, userEvent };
      }
    }
    const marks = node.getChildren(nodeName === "FencedCode" ? "CodeMark" : "MathMark");
    const closed = marks.length >= 2 && close.number > open.number;
    const changes: ChangeSpec[] = [{ from: open.from, to: Math.min(open.to + 1, doc.length) }];
    if (closed) changes.push({ from: Math.max(close.from - 1, open.to + 1), to: close.to });
    const cs = state.changes(changes);
    return { changes: cs, selection: state.selection.map(cs), userEvent };
  }
  const lines = selectedLines(state);
  const prefix = /^[ \t]*(?:>[ \t]?)*/.exec(lines[0]!.text)![0];
  const content = lines.map((l) => l.text).join("\n");
  const fence = fenceChar === "$" ? "$$" : fenceFor(content);
  const info = fenceChar === "$" ? "" : (lang ?? "");
  if (range.empty && isBlank(lines[0]!.text)) {
    const block = `${fence}${info}\n\n${fence}`;
    const at = fence.length + info.length + 1;
    return insertBlock(state, block, [at, at]);
  }
  const first = lines[0]!;
  const last = lines[lines.length - 1]!;
  const changes: ChangeSpec[] = [
    { from: first.from, insert: `${prefix}${fence}${info}\n` },
    { from: last.to, insert: `\n${prefix}${fence}` },
  ];
  const cs = state.changes(changes);
  return { changes: cs, selection: state.selection.map(cs, 1), userEvent, scrollIntoView: true };
}

export function codeBlockCommand(state: EditorState, lang?: string): TransactionSpec | null {
  return fencedToggle(state, "FencedCode", "`", lang);
}

export function mathBlockCommand(state: EditorState): TransactionSpec | null {
  return fencedToggle(state, "MathBlock", "$");
}

export function tableTemplate(rows: number, cols: number, header: (i: number) => string): string {
  const head = Array.from({ length: cols }, (_, i) => header(i));
  const widths = head.map((h) => Math.max(3, h.length));
  const row = (cells: string[]) => `| ${cells.map((c, i) => c.padEnd(widths[i]!)).join(" | ")} |`;
  const lines = [row(head), row(widths.map((w) => "-".repeat(w)))];
  for (let r = 0; r < rows; r++) lines.push(row(widths.map(() => "")));
  return lines.join("\n");
}

export const insertTableCommand: SourceCommand<CommandArgs["table"]> = (state, args, env) => {
  const cols = Math.max(1, Math.min(args?.cols ?? 3, 20));
  const rows = Math.max(0, Math.min(args?.rows ?? 2, 200));
  const label = (i: number) => `${env.t("table.header")} ${i + 1}`;
  const block = tableTemplate(rows, cols, label);
  return insertBlock(state, block, [2, 2 + label(0).length]);
};

export function hrCommand(state: EditorState): TransactionSpec {
  return insertBlock(state, "---");
}

export function frontmatterCommand(state: EditorState): TransactionSpec {
  const doc = state.doc;
  const tree = treeUpTo(state, Math.min(doc.length, 2000));
  const fm = tree.topNode.firstChild;
  if (fm && fm.name === "FrontMatter") {
    const pos = doc.lines > 1 ? doc.line(2).from : doc.length;
    return { selection: EditorSelection.cursor(pos), scrollIntoView: true };
  }
  const tail = doc.length && !isBlank(doc.line(1).text) ? "\n" : "";
  return {
    changes: { from: 0, insert: `---\n\n---\n${tail}` },
    selection: EditorSelection.cursor(4),
    userEvent,
    scrollIntoView: true,
  };
}

/* ------------------------------------------------------------------ */
/* Components                                                           */
/* ------------------------------------------------------------------ */

export function componentMarkup(
  registry: ComponentRegistry,
  name: string,
  props: Record<string, PropValue> = {},
  children?: string,
): { text: string; block: boolean; select: [number, number] } {
  const spec = registry.get(name);
  const all: Record<string, PropValue> = {};
  for (const [key, p] of Object.entries(spec?.props ?? {})) {
    if (key in props) continue;
    if (!p.required) continue;
    all[key] = p.default ?? (p.type === "enum" ? (p.options?.[0] ?? "") : p.type === "boolean" ? true : "");
  }
  Object.assign(all, props);
  const attrs = formatJsxAttributes(all);
  const block = !spec || spec.kind === "flow";
  if (spec && !spec.hasChildren) {
    const text = `<${name}${attrs} />`;
    return { text, block, select: [text.length, text.length] };
  }
  const inner = children || spec?.defaultChildren || "";
  const open = `<${name}${attrs}>`;
  const sep = block ? "\n" : "";
  const text = `${open}${sep}${inner}${sep}</${name}>`;
  const start = open.length + sep.length;
  return { text, block, select: [start, start + inner.length] };
}

export const componentCommand: SourceCommand<CommandArgs["component"]> = (state, args, env) => {
  if (!args?.name) return null;
  if (!env.registry.has(args.name) && !env.features.unknownComponents) return null;
  const range = state.selection.main;
  const selected = state.sliceDoc(range.from, range.to);
  const m = componentMarkup(env.registry, args.name, args.props, selected);
  if (m.block) return insertBlock(state, m.text, m.select);
  return {
    changes: { from: range.from, to: range.to, insert: m.text },
    selection: EditorSelection.single(range.from + m.select[0], range.from + m.select[1]),
    userEvent,
  };
};

/* ------------------------------------------------------------------ */
/* Misc                                                                 */
/* ------------------------------------------------------------------ */

export function insertZwnj(state: EditorState): TransactionSpec {
  return { ...state.replaceSelection(ZWNJ), userEvent: "input.type", scrollIntoView: true };
}

function* directionLines(state: EditorState) {
  const ranges = state.selection.ranges;
  const tree = treeUpTo(state, state.doc.lineAt(ranges[ranges.length - 1]!.to).to);
  let lastLine = 0;
  for (const range of ranges) {
    for (const line of selectedLines(state, range)) {
      if (line.number === lastLine) continue;
      lastLine = line.number;
      // An invisible mark would turn a paragraph separator into a non-empty line.
      if (!range.empty && !line.text.trim()) continue;
      if (line.to > tree.length) continue;
      let node: SyntaxNode | null = tree.resolve(line.to, line.length ? -1 : 1);
      while (node && !VERBATIM_BLOCKS.has(node.name) && node.name !== "Table" && node.name !== "HorizontalRule") {
        node = node.parent;
      }
      if (!node) yield line;
    }
  }
}

export function canToggleLineDirection(state: EditorState): boolean {
  return !directionLines(state).next().done;
}

function toggleLineDirection(state: EditorState, dir?: BlockDirection): TransactionSpec | null {
  const lines = [...directionLines(state)];
  if (!lines.length) return null;
  const head = state.selection.main.head;
  const line = lines.find((l) => l.from <= head && head <= l.to) ?? lines[0]!;
  const current = leadingDirMark(line.text, blockPrefixLength(line.text)) ?? "auto";
  const natural = detectLineDirection(applyLineDirectionMark(line.text, "auto").text) ?? state.facet(baseDirection);
  const target = dir ?? nextDirectionOverride(current, natural);
  const edits: ChangeSpec[] = [];
  const markEnds = new Map<number, number>();
  for (const selected of lines) {
    const mark = applyLineDirectionMark(selected.text, target);
    if (mark.text === selected.text) continue;
    const from = selected.from + mark.markStart;
    const to = selected.from + mark.oldMarkEnd;
    edits.push({ from, to, insert: mark.text.slice(mark.markStart, mark.newMarkEnd) });
    if (target !== "auto") markEnds.set(from, to);
  }
  const changes = state.changes(edits);
  const ranges = state.selection.ranges.map((range) => {
    const end = range.empty ? markEnds.get(range.head) : undefined;
    return end === undefined ? range.map(changes) : EditorSelection.cursor(changes.mapPos(end, 1));
  });
  return { changes, selection: EditorSelection.create(ranges, state.selection.mainIndex), userEvent, scrollIntoView: true };
}

const CLEARABLE = new Map<string, string>([
  ["StrongEmphasis", "EmphasisMark"],
  ["Emphasis", "EmphasisMark"],
  ["Strikethrough", "StrikethroughMark"],
  ["InlineCode", "CodeMark"],
  ["InlineMath", "MathMark"],
]);

export function clearFormattingCommand(state: EditorState): TransactionSpec | null {
  const range = state.selection.main;
  const tree = treeUpTo(state, range.to);
  const changes: Array<{ from: number; to: number }> = [];
  const visit = (node: SyntaxNode) => {
    const mark = CLEARABLE.get(node.name);
    if (mark) for (const m of markChildren(node, mark)) changes.push({ from: m.from, to: m.to });
    else if (node.name === "Link") {
      const parts = linkParts(node);
      if (parts) changes.push({ from: node.from, to: parts.textFrom }, { from: parts.textTo, to: node.to });
    }
  };
  if (range.empty) {
    for (let n: SyntaxNode | null = tree.resolveInner(range.head, -1); n; n = n.parent) {
      if (n.from < range.head && range.head < n.to) visit(n);
    }
  } else {
    tree.iterate({
      from: range.from,
      to: range.to,
      enter: (ref) => {
        if (ref.to > range.from && ref.from < range.to) visit(ref.node);
      },
    });
  }
  if (!changes.length) return null;
  changes.sort((a, b) => a.from - b.from);
  const merged: Array<{ from: number; to: number }> = [];
  for (const c of changes) {
    const last = merged[merged.length - 1];
    if (last && c.from <= last.to) last.to = Math.max(last.to, c.to);
    else merged.push({ ...c });
  }
  const cs = state.changes(merged);
  return { changes: cs, selection: state.selection.map(cs), userEvent };
}

/* ------------------------------------------------------------------ */
/* Dispatch table                                                       */
/* ------------------------------------------------------------------ */

const FEATURE_GATE: Partial<Record<CommandId, (f: FeatureFlags) => boolean>> = {
  strike: (f) => f.strikethrough,
  inlineMath: (f) => f.math,
  mathBlock: (f) => f.math,
  taskList: (f) => f.taskLists,
  table: (f) => f.gfmTables,
  callout: (f) => f.callouts,
  codeBlock: (f) => f.codeBlocks,
  mermaid: (f) => f.mermaid && f.codeBlocks,
  image: (f) => f.images,
  component: (f) => f.customJsx,
  frontmatter: (f) => f.frontmatter,
  insertZwnj: () => true,
};

export function featureAllows(command: CommandId, features: FeatureFlags): boolean {
  return FEATURE_GATE[command]?.(features) ?? true;
}

const TABLE_OPS = new Set<CommandId>([
  "addRowBefore",
  "addRowAfter",
  "deleteRow",
  "addColumnBefore",
  "addColumnAfter",
  "deleteColumn",
  "deleteTable",
  "alignColumn",
]);

export function isTableOp(command: CommandId): boolean {
  return TABLE_OPS.has(command);
}

/**
 * Pure transformation for a command, or null if it doesn't apply.
 * History, view options and picker-driven images are handled by the engine.
 */
export function buildCommand(state: EditorState, command: CommandId, args: unknown, env: CommandEnv): TransactionSpec | null {
  if (!featureAllows(command, env.features)) return null;
  switch (command) {
    case "bold":
    case "italic":
    case "strike":
    case "code":
    case "inlineMath":
      return toggleInline(state, command);
    case "link":
      return linkCommand(state, args as CommandArgs["link"], env);
    case "image":
      return imageCommand(state, args as CommandArgs["image"], env);
    case "heading":
      return headingCommand(state, (args as CommandArgs["heading"])?.level ?? 2);
    case "paragraph":
      return paragraphCommand(state);
    case "bulletList":
      return listCommand(state, "bullet");
    case "orderedList":
      return listCommand(state, "ordered");
    case "taskList":
      return listCommand(state, "task");
    case "blockquote":
      return blockquoteCommand(state);
    case "callout":
      return calloutCommand(state, (args as CommandArgs["callout"])?.kind);
    case "codeBlock":
      return codeBlockCommand(state, (args as CommandArgs["codeBlock"])?.lang);
    case "mermaid":
      return insertBlock(state, "```mermaid\ngraph TD\n  A[Start] --> B[End]\n```");
    case "mathBlock":
      return mathBlockCommand(state);
    case "table":
      return insertTableCommand(state, args as CommandArgs["table"], env);
    case "hr":
      return hrCommand(state);
    case "component":
      return componentCommand(state, args as CommandArgs["component"], env);
    case "frontmatter":
      return frontmatterCommand(state);
    case "insertZwnj":
      return insertZwnj(state);
    case "toggleDir":
      return toggleLineDirection(state, (args as CommandArgs["toggleDir"])?.dir);
    case "clearFormatting":
      return clearFormattingCommand(state);
    default:
      if (TABLE_OPS.has(command)) return tableCommand(state, command, args as CommandArgs["alignColumn"]);
      return null;
  }
}

export { inTable };
