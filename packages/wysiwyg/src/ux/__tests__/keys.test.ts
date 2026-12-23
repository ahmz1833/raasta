import { afterEach, describe, expect, it } from "vitest";
import { TextSelection } from "prosemirror-state";
import { getSelectionState, runCommand } from "../index.js";
import { doc, h, li, makeView, p, reconfigure, table, td, th, tr, ul, type TestView } from "./harness.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});
const open = (...args: Parameters<typeof makeView>) => (tv = makeView(...args));

describe("Tab outside lists and tables", () => {
  it("leaves the editor unless tabIndents is on", () => {
    const v = open(doc(p("x")), { cursor: 2 });
    expect(v.press("Tab")).toBe(false);
    v.h.setOptions({ features: { tabIndents: true } });
    expect(v.press("Tab")).toBe(true);
    expect(v.press("Tab", { shift: true })).toBe(true);
    expect(v.text()).toBe("x");
  });

  it("leaves after Escape, also from a list", () => {
    const v = open(doc(ul(li(p("a")), li(p("b")))), { cursor: 8, options: { features: { tabIndents: true } } });
    const before = v.view.state.doc;
    const key = (name: string) => {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      v.view.dom.dispatchEvent(event);
      return event.defaultPrevented;
    };
    key("Escape");
    expect(key("Tab")).toBe(false);
    expect(v.view.state.doc.eq(before)).toBe(true);
    key("Escape");
    key("ArrowLeft");
    expect(key("Tab")).toBe(true);
  });
});

describe("ZWNJ and invisibles", () => {
  it("Shift-Space and Mod-Shift-2 insert U+200C and are consumed", () => {
    const v = open(doc(p("می")), { cursor: 3 });
    expect(v.press(" ", { shift: true })).toBe(true);
    v.type("روم");
    expect(v.text()).toBe("می‌روم");
    expect(v.press("@", { shift: true, ctrl: true, keyCode: 50 })).toBe(true);
    expect(v.text()).toBe("می‌روم‌");
  });

  it("does not bind when zwnjShortcuts is off", () => {
    const v = open(doc(p("x")), { cursor: 2, options: { features: { zwnjShortcuts: false } } });
    expect(v.press(" ", { shift: true })).toBe(false);
  });

  it("nearZwnj and invisible decorations", () => {
    const v = open(doc(p("می‌روم")), { cursor: 4 });
    expect(getSelectionState(v.view.state, v.h.ctx).nearZwnj).toBe(true);
    expect(v.view.dom.querySelector(".rst-invisible")).toBeNull();
    runCommand(v.view, "toggleInvisibles", undefined, v.h.ctx);
    const mark = v.view.dom.querySelector(".rst-invisible");
    expect(mark?.getAttribute("data-char")).toBe("zwnj");
    expect(getSelectionState(v.view.state, v.h.ctx).active.toggleInvisibles).toBe(true);
    v.type("‌");
    expect(v.view.dom.querySelectorAll(".rst-invisible")).toHaveLength(2);
    runCommand(v.view, "toggleInvisibles", undefined, v.h.ctx);
    expect(v.view.dom.querySelector(".rst-invisible")).toBeNull();
  });

  it("a live showInvisibles change overrides the manual toggle", () => {
    const v = open(doc(p("a b")));
    v.h.setOptions({ features: { showInvisibles: true } });
    reconfigure(v);
    expect(v.view.dom.querySelector(".rst-invisible")?.getAttribute("data-char")).toBe("nbsp");
  });
});

describe("smart pairs", () => {
  it("auto-closes and types over", () => {
    const v = open(doc(p()), { cursor: 1 });
    v.type("(");
    expect(v.text()).toBe("()");
    v.type("x)");
    expect(v.text()).toBe("(x)");
    expect(v.view.state.selection.from).toBe(4);
    v.type(" «");
    expect(v.text()).toBe("(x) «»");
  });

  it("leaves apostrophes in words alone", () => {
    const v = open(doc(p()), { cursor: 1 });
    v.type("don't");
    expect(v.text()).toBe("don't");
  });

  it("Backspace deletes an empty pair", () => {
    const v = open(doc(p()), { cursor: 1 });
    v.type("[");
    expect(v.press("Backspace")).toBe(true);
    expect(v.text()).toBe("");
  });

  it("wraps a selection", () => {
    const v = open(doc(p("سلام")), { select: [1, 5] });
    v.type("«");
    expect(v.text()).toBe("«سلام»");
  });

  it("is off when disabled", () => {
    const v = open(doc(p()), { cursor: 1, options: { features: { smartPairs: false } } });
    v.type("(");
    expect(v.text()).toBe("(");
  });
});

describe("keymap", () => {
  it("Mod-Alt-2 makes a heading, Backspace at start lifts it", () => {
    const v = open(doc(p("x")), { cursor: 1 });
    v.press("2", { ctrl: true, alt: true });
    expect(v.view.state.doc.firstChild!.attrs.level).toBe(2);
    v.press("Backspace");
    expect(v.view.state.doc.firstChild!.type.name).toBe("paragraph");
  });

  it("Mod-/ requests source mode", () => {
    const v = open(doc(p("x")));
    expect(v.press("/", { ctrl: true })).toBe(true);
    expect(v.h.engine.requestMode).toHaveBeenCalledWith("source");
  });

  it("list Enter splits; Enter on empty item exits; task items stay tasks", () => {
    const v = open(doc(ul(li(p("a")))), { cursor: 4 });
    v.press("Enter");
    expect(v.view.state.doc.firstChild!.childCount).toBe(2);
    v.press("Enter");
    expect(v.view.state.doc.lastChild!.type.name).toBe("paragraph");

    const t = makeView(doc(ul(liTask("a"))), { cursor: 4 });
    t.press("Enter");
    expect(t.view.state.doc.firstChild!.child(1).attrs.checked).toBe(false);
    // Backspace at start of a task item first drops the checkbox, then lifts.
    t.press("Backspace");
    expect(t.view.state.doc.firstChild!.child(1).attrs.checked).toBe(null);
    t.destroy();
  });

  it("Tab sinks a list item", () => {
    const v = open(doc(ul(li(p("a")), li(p("b")))), { cursor: 9 });
    expect(v.press("Tab")).toBe(true);
    expect(v.view.state.doc.firstChild!.childCount).toBe(1);
  });

  it("Backspace at start of a quote lifts it", () => {
    const v = open(doc(p("x"), h(1, "y")), { cursor: 1 });
    runCommand(v.view, "blockquote", undefined, v.h.ctx);
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.create(v.view.state.doc, 2)));
    v.press("Backspace");
    expect(v.view.state.doc.firstChild!.type.name).toBe("paragraph");
  });

  it("Mod-Home, Mod-End and Home on the first block jump cleanly", () => {
    const v = open(doc(p("first"), p("second")), { cursor: 3 });
    expect(v.press("End", { ctrl: true })).toBe(true);
    expect(v.view.state.selection.from).toBe(v.view.state.doc.content.size - 1);
    // Home on a later block defers to native line-start movement.
    expect(v.press("Home")).toBe(false);
    expect(v.press("Home", { ctrl: true })).toBe(true);
    expect(v.view.state.selection.from).toBe(1);
    // Home on the first block moves synchronously to pos 1.
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.create(v.view.state.doc, 6)));
    expect(v.press("Home")).toBe(true);
    expect(v.view.state.selection.from).toBe(1);
  });
});

function liTask(text: string) {
  return li(p(text)).type.create({ checked: false }, [p(text)]);
}

describe("table keys", () => {
  const grid = () => doc(table(tr(th("A"), th("B")), tr(td("1"), td("2"))), p("after"));
  const cellText = (v: TestView) => v.view.state.selection.$from.parent.textContent;

  it("Tab moves through cells and grows the table from the last cell", () => {
    const v = open(grid(), { cursor: 3 });
    v.press("Tab");
    expect(cellText(v)).toBe("B");
    v.press("Tab");
    v.press("Tab");
    expect(cellText(v)).toBe("2");
    v.press("Tab");
    expect(v.view.state.doc.firstChild!.childCount).toBe(3);
    expect(v.view.state.selection.$from.parent.type.name).toBe("table_cell");
    v.press("Tab", { shift: true });
    expect(cellText(v)).toBe("2");
  });

  it("Enter moves down, then exits from an empty last row", () => {
    const v = open(grid(), { cursor: 3 });
    v.press("Enter");
    expect(cellText(v)).toBe("1");
    v.press("Enter");
    expect(v.view.state.doc.firstChild!.childCount).toBe(3);
    v.press("Enter");
    expect(v.view.state.doc.firstChild!.childCount).toBe(2);
    expect(v.view.state.selection.$from.parent.type.name).toBe("paragraph");
  });

  it("Mod-Enter exits below", () => {
    const v = open(grid(), { cursor: 3 });
    v.press("Enter", { ctrl: true });
    expect(v.view.state.doc.child(1).type.name).toBe("paragraph");
    expect(v.view.state.selection.$from.parent.textContent).toBe("");
  });
});
