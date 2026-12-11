import type { Node as PMNode, Schema } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { types } from "./util.js";

/** GFM table: first row is the header row, every other row is a body row. */
export function createTable(schema: Schema, rows: number, cols: number, headerTexts?: string[]): PMNode {
  const t = types(schema);
  const r = Math.max(1, Math.min(rows, 200));
  const c = Math.max(1, Math.min(cols, 50));
  const out: PMNode[] = [];
  for (let i = 0; i < r; i++) {
    const cells: PMNode[] = [];
    for (let j = 0; j < c; j++) {
      const text = i === 0 ? headerTexts?.[j] : undefined;
      const type = i === 0 ? t.table_header : t.table_cell;
      cells.push(type.create(null, text ? schema.text(text) : null));
    }
    out.push(t.table_row.create(null, cells));
  }
  return t.table.create(null, out);
}

/**
 * Re-establish the GFM invariant (header cells exactly in the first row) on
 * every table touched by `tr`, after row moves / inserts above the header.
 */
export function normalizeTableHeaders(tr: Transaction, from = 0, to = tr.doc.content.size): Transaction {
  const t = types(tr.doc.type.schema);
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type !== t.table) return node.type.isBlock && !node.isTextblock;
    node.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffset) => {
        const want = rowIndex === 0 ? t.table_header : t.table_cell;
        if (cell.type !== want) tr.setNodeMarkup(pos + 1 + rowOffset + 1 + cellOffset, want, cell.attrs);
      });
    });
    return false;
  });
  return tr;
}
