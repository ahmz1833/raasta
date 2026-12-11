import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";
import type { CommandArgs, CommandId } from "@raasta/core";
import { enclosing, treeUpTo } from "./syntax.js";

interface Row {
  prefix: string;
  cells: string[];
}

/** Split a GFM table row into trimmed cells. Per GFM only `\|` escapes a pipe, even inside code spans. */
export function splitRow(text: string): Row {
  const prefix = /^[ \t]*(?:>[ \t]?)*[ \t]*/.exec(text)![0];
  const body = text.slice(prefix.length);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === "\\" && i + 1 < body.length) {
      cur += ch + body[i + 1];
      i++;
      continue;
    }
    if (ch === "|") {
      cells.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur);
  // Leading/trailing pipes produce empty edge cells.
  if (cells.length > 1 && cells[0]!.trim() === "") cells.shift();
  if (cells.length > 1 && cells[cells.length - 1]!.trim() === "") cells.pop();
  return { prefix, cells: cells.map((c) => c.trim()) };
}

function cellIndexAt(text: string, column: number): number {
  const prefix = /^[ \t]*(?:>[ \t]?)*[ \t]*/.exec(text)![0];
  const before = text.slice(0, column);
  const starts = text.slice(prefix.length).startsWith("|");
  let count = 0;
  for (let i = prefix.length; i < before.length; i++) {
    const ch = before[i];
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === "|") count++;
  }
  return Math.max(0, starts ? count - 1 : count);
}

function formatRow(row: Row): string {
  return `${row.prefix}| ${row.cells.join(" | ")} |`;
}

function alignCell(align: "left" | "center" | "right" | null): string {
  return align === "left" ? ":---" : align === "center" ? ":---:" : align === "right" ? "---:" : "---";
}

export function inTable(state: EditorState): boolean {
  const { from, to } = state.selection.main;
  return !!enclosing(treeUpTo(state, to), from, to, "Table");
}

/** Structural edits on the GFM table around the cursor. Rows are re-emitted in a normalized `| a | b |` form. */
export function tableCommand(state: EditorState, command: CommandId, args?: CommandArgs["alignColumn"]): TransactionSpec | null {
  const doc = state.doc;
  const head = state.selection.main.head;
  const node = enclosing(treeUpTo(state, head), head, head, "Table");
  if (!node) return null;
  const firstLine = doc.lineAt(node.from);
  const lastLine = doc.lineAt(node.to);
  if (command === "deleteTable") {
    const from = firstLine.from;
    const to = Math.min(lastLine.to + 1, doc.length);
    return { changes: { from, to }, selection: EditorSelection.cursor(from), userEvent: "delete" };
  }
  const rows: Row[] = [];
  for (let n = firstLine.number; n <= lastLine.number; n++) rows.push(splitRow(doc.line(n).text));
  if (rows.length < 2) return null;
  const cols = Math.max(...rows.map((r) => r.cells.length));
  for (const r of rows) while (r.cells.length < cols) r.cells.push(r === rows[1] ? "---" : "");
  const cursorLine = doc.lineAt(head);
  let rowIndex = cursorLine.number - firstLine.number;
  let col = Math.min(cellIndexAt(cursorLine.text, head - cursorLine.from), cols - 1);
  const prefix = rows[0]!.prefix;
  const empty = (): Row => ({ prefix, cells: Array.from({ length: rows[0]!.cells.length }, () => "") });

  switch (command) {
    case "addRowBefore":
      if (rowIndex <= 1) return null;
      rows.splice(rowIndex, 0, empty());
      break;
    case "addRowAfter": {
      const at = rowIndex <= 1 ? 2 : rowIndex + 1;
      rows.splice(at, 0, empty());
      rowIndex = at;
      break;
    }
    case "deleteRow":
      if (rowIndex <= 1) return null;
      rows.splice(rowIndex, 1);
      rowIndex = Math.min(rowIndex, rows.length - 1);
      if (rowIndex === 1) rowIndex = 0;
      break;
    case "addColumnBefore":
    case "addColumnAfter": {
      const at = command === "addColumnBefore" ? col : col + 1;
      rows.forEach((r, i) => r.cells.splice(at, 0, i === 1 ? "---" : ""));
      col = at;
      break;
    }
    case "deleteColumn":
      if (cols <= 1) return tableCommand(state, "deleteTable");
      for (const r of rows) r.cells.splice(col, 1);
      col = Math.min(col, cols - 2);
      break;
    case "alignColumn":
      rows[1]!.cells[col] = alignCell(args?.align ?? null);
      break;
    default:
      return null;
  }

  const lines = rows.map(formatRow);
  const text = lines.join("\n");
  let pos = firstLine.from;
  for (let i = 0; i < rowIndex; i++) pos += lines[i]!.length + 1;
  // Cursor goes after `| ` of the target cell.
  const row = rows[rowIndex]!;
  pos += row.prefix.length + 2;
  for (let c = 0; c < col; c++) pos += row.cells[c]!.length + 3;
  return {
    changes: { from: firstLine.from, to: lastLine.to, insert: text },
    selection: EditorSelection.cursor(pos),
    userEvent: "input.format",
  };
}
