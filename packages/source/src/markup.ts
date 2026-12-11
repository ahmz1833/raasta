import type { EditorState, Line } from "@codemirror/state";
import type { PropValue } from "@raasta/core";

/** Block-level prefix of a Markdown source line, split into its parts. */
export interface LinePrefix {
  indent: string;
  quote: string;
  /** Whitespace between the quote markers and a list marker. */
  inner: string;
  list: string;
  task: string;
  heading: string;
  /** Offset where content starts. */
  end: number;
}

const PREFIX_RE =
  /^([ \t]*)((?:>[ \t]?)*)([ \t]*)((?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$))?(\[[ xX]\](?:[ \t]+|$))?(#{1,6}(?:[ \t]+|$))?/;

export function parsePrefix(text: string): LinePrefix {
  const m = PREFIX_RE.exec(text)!;
  let list = m[4] ?? "";
  let task = m[5] ?? "";
  // `*text*` / `-1` are not list items; the regex already demands whitespace after the marker.
  if (!list) task = "";
  // `---` / `***` thematic breaks are not list items.
  if (list && /^[ \t]*(?:([-*_])[ \t]*){3,}$/.test(text.slice(m[1]!.length + m[2]!.length))) {
    list = "";
    task = "";
  }
  const heading = m[6] ?? "";
  const indent = m[1]!;
  const quote = m[2]!;
  const inner = m[3]!;
  return {
    indent,
    quote,
    inner,
    list,
    task,
    heading,
    end: indent.length + quote.length + inner.length + list.length + task.length + heading.length,
  };
}

export type ListKind = "bullet" | "ordered" | "task" | null;

export function listKind(p: LinePrefix): ListKind {
  if (!p.list) return null;
  if (/^\d/.test(p.list)) return "ordered";
  return p.task ? "task" : "bullet";
}

export function headingLevel(p: LinePrefix): number {
  return p.heading ? p.heading.trimEnd().length : 0;
}

export function isBlank(text: string): boolean {
  return text.trim() === "";
}

/** Lines touched by the main selection (a selection ending at column 0 excludes that line). */
export function selectedLines(state: EditorState): Line[] {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  let last = state.doc.lineAt(to).number;
  if (to > from && state.doc.line(last).from === to && last > first) last--;
  const out: Line[] = [];
  for (let n = first; n <= last; n++) out.push(state.doc.line(n));
  return out;
}

/** Shortest backtick fence that cannot be closed by a run inside `content`. */
export function fenceFor(content: string, ch: "`" | "~" = "`", min = 3): string {
  let longest = 0;
  const re = ch === "`" ? /`+/g : /~+/g;
  for (const m of content.matchAll(re)) longest = Math.max(longest, m[0].length);
  return ch.repeat(Math.max(min, longest + 1));
}

/** Serialize props as JSX attributes, choosing a quoting that needs no escapes. */
export function formatJsxAttributes(props: Record<string, PropValue>): string {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (value === true) parts.push(name);
    else if (typeof value === "string") {
      if (!value.includes('"')) parts.push(`${name}="${value}"`);
      else if (!value.includes("'")) parts.push(`${name}='${value}'`);
      else parts.push(`${name}={${JSON.stringify(value)}}`);
    } else parts.push(`${name}={${JSON.stringify(value)}}`);
  }
  return parts.length ? " " + parts.join(" ") : "";
}
