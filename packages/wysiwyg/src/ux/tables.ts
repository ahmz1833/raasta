/**
 * Table editing UX on top of prosemirror-tables.
 *
 * Direction rule (see bidi.ts): the table element takes the direction of its
 * first strong header text (else explicit/inherited document direction), so
 * columns are laid out in the reading order of the header; every cell gets its
 * own computed `dir` for its content only, never reordering columns.
 */
import { Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  CellSelection,
  cellAround,
  deleteColumn,
  deleteRow,
  deleteTable,
  findTable,
  goToNextCell,
  isInTable,
  moveTableColumn,
  moveTableRow,
  nextCell,
  selectedRect,
  TableMap,
} from "prosemirror-tables";
import type { CommandArgs, CommandId, TextDirection } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { directionAt } from "./bidi.js";
import { createIcon } from "./icons.js";
import { boundaryFor, mountFloating, placeFloating, trackViewport } from "./popover.js";
import { normalizeTableHeaders } from "./table-model.js";
import { editable, features, types } from "./util.js";
import type { UxRuntime } from "./runtime.js";

export const TABLE_COMMANDS = [
  "addRowBefore",
  "addRowAfter",
  "deleteRow",
  "addColumnBefore",
  "addColumnAfter",
  "deleteColumn",
  "deleteTable",
  "alignColumn",
] as const satisfies readonly CommandId[];

export type TableCommandId = (typeof TABLE_COMMANDS)[number];

/** Run a prosemirror-tables command and keep the header row in GFM shape. */
function normalized(cmd: Command): Command {
  return (state, dispatch, view) =>
    cmd(
      state,
      dispatch &&
        ((tr: Transaction) => {
          const found = findTable(tr.selection.$from);
          if (found) normalizeTableHeaders(tr, found.pos, found.pos + found.node.nodeSize);
          dispatch(tr);
        }),
      view,
    );
}

/** Deleting the header row would leave a table GFM cannot express. */
const deleteRowSafe: Command = (state, dispatch, view) => {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state);
  if (rect.top === 0 && rect.bottom >= rect.map.height) return deleteTable(state, dispatch);
  return normalized(deleteRow)(state, dispatch, view);
};

export function alignColumn(align: "left" | "center" | "right" | null): Command {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      const tr = state.tr;
      const seen = new Set<number>();
      for (let row = 0; row < rect.map.height; row++) {
        for (let col = rect.left; col < rect.right; col++) {
          const cellPos = rect.map.map[row * rect.map.width + col]!;
          if (seen.has(cellPos)) continue;
          seen.add(cellPos);
          const cell = rect.table.nodeAt(cellPos);
          if (cell && cell.attrs.align !== align) {
            tr.setNodeMarkup(rect.tableStart + cellPos, undefined, { ...cell.attrs, align });
          }
        }
      }
      dispatch(tr);
    }
    return true;
  };
}

export function moveRow(delta: -1 | 1): Command {
  return (state, dispatch, view) => {
    if (!isInTable(state)) return false;
    const rect = selectedRect(state);
    const from = delta < 0 ? rect.top : rect.bottom - 1;
    const to = from + delta;
    if (to < 0 || to >= rect.map.height || rect.bottom - rect.top !== 1) return false;
    return normalized(moveTableRow({ from, to, select: true }))(state, dispatch, view);
  };
}

export function moveColumn(delta: -1 | 1): Command {
  return (state, dispatch, view) => {
    if (!isInTable(state)) return false;
    const rect = selectedRect(state);
    const from = delta < 0 ? rect.left : rect.right - 1;
    const to = from + delta;
    if (to < 0 || to >= rect.map.width || rect.right - rect.left !== 1) return false;
    return moveTableColumn({ from, to, select: true })(state, dispatch, view);
  };
}

export function tableCommand(id: TableCommandId, args?: CommandArgs["alignColumn"]): Command {
  switch (id) {
    case "addRowBefore":
      return normalized(addRowBefore);
    case "addRowAfter":
      return normalized(addRowAfter);
    case "deleteRow":
      return deleteRowSafe;
    case "addColumnBefore":
      return addColumnBefore;
    case "addColumnAfter":
      return addColumnAfter;
    case "deleteColumn":
      return deleteColumn;
    case "deleteTable":
      return deleteTable;
    case "alignColumn":
      return alignColumn(args?.align ?? null);
  }
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                             */
/* ------------------------------------------------------------------ */

function cursorCell(state: EditorState) {
  const sel = state.selection;
  if (!(sel instanceof TextSelection)) return null;
  const $cell = cellAround(sel.$head);
  if (!$cell) return null;
  const table = findTable(sel.$head);
  return table ? { $cell, table } : null;
}

function selectCellStart(tr: Transaction, cellPos: number): Transaction {
  return tr.setSelection(TextSelection.near(tr.doc.resolve(cellPos + 1)));
}

const tabForward: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  if (goToNextCell(1)(state, dispatch)) return true;
  // Last cell: grow the table like a spreadsheet.
  let grown: Transaction | null = null;
  if (!normalized(addRowAfter)(state, (tr) => (grown = tr))) return false;
  if (dispatch && grown) {
    const tr: Transaction = grown;
    goToNextCell(1)(state.apply(tr), (moved) => tr.setSelection(moved.selection));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

const tabBackward: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  goToNextCell(-1)(state, dispatch);
  return true;
};

function rowIsEmpty(state: EditorState, tablePos: number, map: TableMap, row: number): boolean {
  const table = state.doc.nodeAt(tablePos)!;
  for (let col = 0; col < map.width; col++) {
    const cell = table.nodeAt(map.map[row * map.width + col]!);
    if (cell && cell.content.size > 0) return false;
  }
  return true;
}

function exitTable(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, tablePos: number, after: boolean): boolean {
  const table = state.doc.nodeAt(tablePos);
  if (!table) return false;
  const t = types(state.schema);
  const pos = after ? tablePos + table.nodeSize : tablePos;
  const $pos = state.doc.resolve(pos);
  if (!$pos.parent.canReplaceWith($pos.index(), $pos.index(), t.paragraph)) return false;
  if (dispatch) {
    const tr = state.tr.insert(pos, t.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/** Enter moves to the cell below; in an empty last row it leaves the table. */
const enterInCell: Command = (state, dispatch) => {
  const found = cursorCell(state);
  if (!found) return false;
  const { $cell, table } = found;
  const below = nextCell($cell, "vert", 1);
  if (below) {
    if (dispatch) dispatch(selectCellStart(state.tr, below.pos).scrollIntoView());
    return true;
  }
  const map = TableMap.get(table.node);
  const rect = map.findCell($cell.pos - table.start);
  const lastRow = map.height - 1;
  if (rect.top > 0 && rect.top === lastRow && rowIsEmpty(state, table.pos, map, lastRow)) {
    if (!dispatch) return true;
    const tr = state.tr;
    const rowStart = table.start + map.positionAt(lastRow, 0, table.node) - 1;
    const row = state.doc.resolve(rowStart + 1).parent;
    tr.delete(rowStart, rowStart + row.nodeSize);
    const after = tr.mapping.map(table.pos + table.node.nodeSize);
    const t = types(state.schema);
    tr.insert(after, t.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, after + 1));
    dispatch(tr.scrollIntoView());
    return true;
  }
  return normalized(addRowAfter)(
    state,
    dispatch &&
      ((tr: Transaction) => {
        const $c = cellAround(tr.selection.$head);
        const next = $c && nextCell($c, "vert", 1);
        if (next) selectCellStart(tr, next.pos);
        dispatch(tr.scrollIntoView());
      }),
  );
};

const exitBelow: Command = (state, dispatch) => {
  const table = findTable(state.selection.$head);
  return !!table && exitTable(state, dispatch, table.pos, true);
};

/** Arrow out of a table that is the first/last block, which would otherwise trap the caret. */
function arrowEscape(dir: "up" | "down"): Command {
  return (state, dispatch, view) => {
    const found = cursorCell(state);
    if (!found) return false;
    const { $cell, table } = found;
    if (nextCell($cell, "vert", dir === "down" ? 1 : -1)) return false;
    if (view && !view.endOfTextblock(dir)) return false;
    const $table = state.doc.resolve(table.pos);
    const sibling = dir === "down" ? $table.parent.maybeChild($table.index() + 1) : $table.index() > 0 ? $table.parent.child($table.index() - 1) : null;
    if (sibling) return false;
    return exitTable(state, dispatch, table.pos, dir === "down");
  };
}

export function tableKeymap(ctx: WysiwygPluginContext): Record<string, Command> {
  const on = (cmd: Command): Command => (state, dispatch, view) =>
    features(ctx).gfmTables && isInTable(state) ? cmd(state, dispatch, view) : false;
  return {
    Tab: on(tabForward),
    "Shift-Tab": on(tabBackward),
    Enter: on(enterInCell),
    "Mod-Enter": on(exitBelow),
    ArrowDown: on(arrowEscape("down")),
    ArrowUp: on(arrowEscape("up")),
  };
}

/* ------------------------------------------------------------------ */
/* Floating controls                                                    */
/* ------------------------------------------------------------------ */

interface ControlSpec {
  id: string;
  icon: string;
  label: string;
  command?: TableCommandId;
  args?: CommandArgs["alignColumn"];
  run?: Command;
  /** Left/right icons follow the table's visual direction. */
  mirror?: boolean;
}

export const tableControlsKey = new PluginKey("rst-table-controls");

class TableControlsView {
  readonly dom: HTMLElement;
  private buttons: Array<{ el: HTMLButtonElement; spec: ControlSpec }> = [];
  private disposeViewport: () => void;
  private tableDir: TextDirection = "ltr";

  constructor(
    private view: EditorView,
    private ctx: WysiwygPluginContext,
    private runtime: UxRuntime,
  ) {
    const doc = (view.dom as HTMLElement).ownerDocument;
    this.dom = doc.createElement("div");
    this.dom.className = "rst-table-controls";
    this.dom.setAttribute("role", "toolbar");
    this.dom.setAttribute("contenteditable", "false");
    this.dom.hidden = true;
    this.dom.addEventListener("mousedown", (e) => e.preventDefault());
    this.dom.addEventListener("keydown", (e) => this.onKey(e));
    this.build();
    this.disposeViewport = trackViewport(view, () => this.position());
    this.update(view);
  }

  private specs(): ControlSpec[][] {
    const t = (k: string) => this.ctx.engine.t(k);
    return [
      [
        { id: "addRowBefore", icon: "addRowBefore", label: t("cmd.addRowBefore"), command: "addRowBefore" },
        { id: "addRowAfter", icon: "addRowAfter", label: t("cmd.addRowAfter"), command: "addRowAfter" },
        { id: "moveRowUp", icon: "moveUp", label: t("table.moveRowUp"), run: moveRow(-1) },
        { id: "moveRowDown", icon: "moveDown", label: t("table.moveRowDown"), run: moveRow(1) },
        { id: "deleteRow", icon: "deleteRow", label: t("cmd.deleteRow"), command: "deleteRow" },
      ],
      [
        { id: "addColumnBefore", icon: "addColumnBefore", label: t("cmd.addColumnBefore"), command: "addColumnBefore", mirror: true },
        { id: "addColumnAfter", icon: "addColumnAfter", label: t("cmd.addColumnAfter"), command: "addColumnAfter", mirror: true },
        { id: "moveColumnBefore", icon: "moveLeft", label: t("table.moveColumnBefore"), run: moveColumn(-1), mirror: true },
        { id: "moveColumnAfter", icon: "moveRight", label: t("table.moveColumnAfter"), run: moveColumn(1), mirror: true },
        { id: "deleteColumn", icon: "deleteColumn", label: t("cmd.deleteColumn"), command: "deleteColumn" },
      ],
      [
        { id: "alignLeft", icon: "alignLeft", label: t("cmd.alignLeft"), command: "alignColumn", args: { align: "left" } },
        { id: "alignCenter", icon: "alignCenter", label: t("cmd.alignCenter"), command: "alignColumn", args: { align: "center" } },
        { id: "alignRight", icon: "alignRight", label: t("cmd.alignRight"), command: "alignColumn", args: { align: "right" } },
        { id: "alignNone", icon: "alignNone", label: t("cmd.alignNone"), command: "alignColumn", args: { align: null } },
      ],
      [{ id: "deleteTable", icon: "deleteTable", label: t("cmd.deleteTable"), command: "deleteTable" }],
    ];
  }

  private build(): void {
    const doc = this.dom.ownerDocument;
    this.dom.replaceChildren();
    this.buttons = [];
    this.dom.setAttribute("aria-label", this.ctx.engine.t("cmd.table"));
    for (const group of this.specs()) {
      const g = doc.createElement("div");
      g.className = "rst-table-controls-group";
      g.setAttribute("role", "group");
      for (const spec of group) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "rst-btn";
        b.tabIndex = -1;
        if (spec.command) b.dataset.command = spec.command;
        else b.dataset.action = spec.id;
        if (spec.args) b.dataset.align = spec.args.align ?? "none";
        b.setAttribute("aria-label", spec.label);
        b.title = spec.label;
        b.appendChild(createIcon(doc, spec.icon));
        if (spec.mirror) b.classList.add("rst-mirror");
        b.addEventListener("click", () => this.run(spec));
        g.appendChild(b);
        this.buttons.push({ el: b, spec });
      }
      this.dom.appendChild(g);
    }
    if (this.buttons[0]) this.buttons[0].el.tabIndex = 0;
  }

  private run(spec: ControlSpec): void {
    const view = this.view;
    if (spec.command) this.runtime.run(view, spec.command, spec.args);
    else if (spec.run) spec.run(view.state, view.dispatch, view);
    view.focus();
  }

  private onKey(e: KeyboardEvent): void {
    const idx = this.buttons.findIndex((b) => b.el === e.target);
    if (e.key === "Escape") {
      e.preventDefault();
      this.view.focus();
      return;
    }
    if (idx < 0) return;
    const rtl = this.dom.getAttribute("dir") === "rtl";
    const step = e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    if (!step) return;
    e.preventDefault();
    const next = this.buttons[(idx + step + this.buttons.length) % this.buttons.length]!;
    this.buttons.forEach((b) => (b.el.tabIndex = -1));
    next.el.tabIndex = 0;
    next.el.focus();
  }

  private tableDom(): HTMLElement | null {
    const found = findTable(this.view.state.selection.$head);
    if (!found) return null;
    const dom = this.view.nodeDOM(found.pos) as HTMLElement | null;
    return dom && dom.nodeType === 1 ? dom : null;
  }

  update(view: EditorView): void {
    this.view = view;
    const state = view.state;
    const show =
      editable(view, this.ctx) &&
      features(this.ctx).gfmTables &&
      isInTable(state) &&
      (view.hasFocus() || this.dom.contains(this.dom.ownerDocument.activeElement));
    if (!show) {
      this.dom.hidden = true;
      return;
    }
    mountFloating(view, this.dom);
    this.dom.hidden = false;
    this.dom.setAttribute("dir", this.ctx.getOptions().uiDir);
    const found = findTable(state.selection.$head);
    this.tableDir = found ? directionAt(state, found.pos + 1, this.ctx.getOptions().dir) : "ltr";
    this.dom.dataset.tableDir = this.tableDir;
    const rect = isInTable(state) ? selectedRect(state) : null;
    const cell = rect ? rect.table.nodeAt(rect.map.map[rect.top * rect.map.width + rect.left]!) : null;
    const align = (cell?.attrs.align as string | null) ?? "none";
    for (const { el, spec } of this.buttons) {
      if (spec.args) el.setAttribute("aria-pressed", String((spec.args.align ?? "none") === align));
      const enabled = spec.command
        ? this.runtime.can(state, spec.command)
        : !!spec.run && spec.run(state, undefined, view);
      el.disabled = !enabled;
    }
    this.position();
  }

  private position(): void {
    if (this.dom.hidden) return;
    const table = this.tableDom();
    if (!table) return;
    const r = table.getBoundingClientRect();
    placeFloating(
      this.dom,
      { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      { side: "top", align: "start", dir: this.tableDir, boundary: boundaryFor(this.view), gap: 4 },
    );
  }

  destroy(): void {
    this.disposeViewport();
    this.dom.remove();
  }
}

export function createTableControlsPlugin(ctx: WysiwygPluginContext, runtime: UxRuntime): Plugin {
  return new Plugin({
    key: tableControlsKey,
    view: (view) => new TableControlsView(view, ctx, runtime),
  });
}

/** True when a cell selection spans whole rows/columns; exported for tests and menus. */
export function isCellSelection(sel: Selection): sel is CellSelection {
  return sel instanceof CellSelection;
}
