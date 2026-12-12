import { afterEach, describe, expect, it } from "vitest";
import { TextSelection } from "prosemirror-state";
import { createPipeline, type MdxComponentSpec } from "@raasta/core";
import { docToMarkdown, parseDocument } from "../../bridge/index.js";
import { canRunCommand, getSelectionState, runCommand } from "../index.js";
import { bq, code, doc, h, li, makeView, p, pd, table, td, th, tr, txt, ul, type TestView } from "./harness.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});
const open = (...args: Parameters<typeof makeView>) => (tv = makeView(...args));
const run = (v: TestView, id: Parameters<typeof runCommand>[1], args?: unknown) =>
  runCommand(v.view, id, args as never, v.h.ctx);
const first = (v: TestView) => v.view.state.doc.firstChild!;

describe("marks and links", () => {
  it("toggles bold on a selection and reports it active", () => {
    const v = open(doc(p("سلام دنیا")), { select: [1, 5] });
    expect(run(v, "bold")).toBe(true);
    expect(getSelectionState(v.view.state, v.h.ctx).active.bold).toBe(true);
    run(v, "bold");
    expect(getSelectionState(v.view.state, v.h.ctx).active.bold).toBe(false);
  });

  it("sets, updates and removes links; rejects javascript:", () => {
    const v = open(doc(p("text")), { select: [1, 5] });
    expect(run(v, "link", { href: "javascript:alert(1)" })).toBe(false);
    expect(run(v, "link", { href: "https://a.ir" })).toBe(true);
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.create(v.view.state.doc, 3)));
    expect(getSelectionState(v.view.state, v.h.ctx).active.link).toBe(true);
    expect(run(v, "link", {})).toBe(true);
    expect(first(v).firstChild!.marks).toHaveLength(0);
  });

  it("clearFormatting removes inline marks", () => {
    const v = open(doc(p(txt("x", ["strong", "em"]))), { select: [1, 2] });
    run(v, "clearFormatting");
    expect(first(v).firstChild!.marks).toHaveLength(0);
  });
});

describe("blocks", () => {
  it("heading toggles and keeps the dir override", () => {
    const v = open(doc(pd("ltr", "Hello")), { cursor: 2 });
    run(v, "heading", { level: 2 });
    expect(first(v).type.name).toBe("heading");
    expect(first(v).attrs).toMatchObject({ level: 2, dir: "ltr" });
    expect(getSelectionState(v.view.state, v.h.ctx).active.heading).toBe(2);
    run(v, "heading", { level: 2 });
    expect(first(v).type.name).toBe("paragraph");
    expect(first(v).attrs.dir).toBe("ltr");
  });

  it("wraps, converts and lifts lists", () => {
    const v = open(doc(p("یک")), { cursor: 2 });
    run(v, "bulletList");
    expect(first(v).type.name).toBe("bullet_list");
    run(v, "taskList");
    expect(first(v).firstChild!.attrs.checked).toBe(false);
    expect(getSelectionState(v.view.state, v.h.ctx).active.taskList).toBe(true);
    run(v, "orderedList");
    expect(first(v).type.name).toBe("ordered_list");
    expect(first(v).firstChild!.attrs.checked).toBe(null);
    run(v, "orderedList");
    expect(first(v).type.name).toBe("paragraph");
  });

  it("task list wraps directly", () => {
    const v = open(doc(p("x")), { cursor: 1 });
    run(v, "taskList");
    expect(first(v).firstChild!.attrs.checked).toBe(false);
  });

  it("blockquote and callout toggles", () => {
    const v = open(doc(p("x")), { cursor: 1 });
    run(v, "blockquote");
    expect(first(v).type.name).toBe("blockquote");
    run(v, "callout", { kind: "tip" });
    expect(first(v).type.name).toBe("callout");
    expect(getSelectionState(v.view.state, v.h.ctx).active.callout).toBe("tip");
    run(v, "callout", { kind: "tip" });
    expect(first(v).type.name).toBe("paragraph");
    run(v, "blockquote");
    run(v, "blockquote");
    expect(first(v).type.name).toBe("paragraph");
  });

  it("code block from paragraph, merging multiple paragraphs", () => {
    const v = open(doc(p("a"), p("b")), { select: [1, 5] });
    run(v, "codeBlock", { lang: "ts" });
    expect(first(v).type.name).toBe("code_block");
    expect(first(v).textContent).toBe("a\nb");
    expect(first(v).attrs.lang).toBe("ts");
  });

  it("inserts table, hr, math block replacing an empty paragraph", () => {
    let v = open(doc(p()), { cursor: 1 });
    run(v, "table", { rows: 2, cols: 3 });
    expect(first(v).type.name).toBe("table");
    expect(first(v).childCount).toBe(2);
    expect(first(v).firstChild!.childCount).toBe(3);
    expect(v.view.state.doc.lastChild!.type.name).toBe("paragraph");
    expect(v.view.state.selection.$from.parent.type.name).toBe("table_header");
    v.destroy();

    v = open(doc(p("x")), { cursor: 2 });
    run(v, "hr");
    expect(v.view.state.doc.child(1).type.name).toBe("horizontal_rule");
    v.destroy();

    v = open(doc(p()), { cursor: 1 });
    run(v, "mathBlock");
    expect(first(v).type.name).toBe("math_block");
    expect(v.view.state.selection.$from.parent.type.name).toBe("math_block");
  });

  it("inline math wraps the selection", () => {
    const v = open(doc(p("a x^2 b")), { select: [3, 6] });
    run(v, "inlineMath");
    expect(first(v).child(1).type.name).toBe("math_inline");
    expect(first(v).child(1).attrs.tex).toBe("x^2");
  });

  it("image needs a safe src; frontmatter is inserted once", () => {
    const v = open(doc(p("x")), { cursor: 2 });
    expect(run(v, "image")).toBe(false);
    expect(canRunCommand(v.view.state, "image", v.h.ctx)).toBe(true);
    expect(run(v, "image", { src: "javascript:x" })).toBe(false);
    expect(run(v, "image", { src: "/a.png", alt: "a" })).toBe(true);
    run(v, "frontmatter");
    run(v, "frontmatter");
    const types = [] as string[];
    v.view.state.doc.forEach((n) => types.push(n.type.name));
    expect(types.filter((t) => t === "frontmatter")).toHaveLength(1);
    expect(first(v).type.name).toBe("frontmatter");
  });

  it.each([
    ["سلام", "ltr", "\u200E", "rtl", "\u200F"],
    ["Hello", "rtl", "\u200F", "ltr", "\u200E"],
  ])("cycles direction for %s, preserving each override in Markdown", (text, opposite, a, natural, b) => {
    const v = open(doc(p(text)), { cursor: 1 });
    const bridge = { pipeline: createPipeline(), registry: v.h.engine.registry };
    for (const [dir, mark] of [[opposite, a], [natural, b], ["auto", ""]]) {
      expect(run(v, "toggleDir")).toBe(true);
      expect(first(v).attrs.dir).toBe("auto");
      expect(getSelectionState(v.view.state, v.h.ctx)).toMatchObject({
        dirOverride: dir, active: { toggleDir: dir === "auto" ? false : dir },
      });
      expect(v.view.state.selection.from).toBe(1 + mark!.length);
      const markdown = docToMarkdown(v.view.state.doc, bridge);
      expect(markdown).toBe(mark + text + "\n");
      expect(parseDocument(markdown, bridge).doc.eq(v.view.state.doc)).toBe(true);
    }
  });

  it("replaces conflicting controls across marks and selected blocks, migrating legacy attrs", () => {
    const d = doc(pd("rtl", txt("\u200E", ["em"]), txt("\u061C\u200Fسلام", ["strong"])), h(2, "Hello"), ul(li(p("\u200Ftask"))));
    const v = open(d, { select: [1, d.content.size - 3] });
    const bridge = { pipeline: createPipeline(), registry: v.h.engine.registry };
    expect(getSelectionState(v.view.state, v.h.ctx).dirOverride).toBe("ltr");
    for (let i = 0; i < 2; i++) {
      run(v, "toggleDir", { dir: "rtl" });
      expect(first(v).firstChild!.marks).toHaveLength(0);
      expect(first(v).attrs.dir).toBe("auto");
      expect(docToMarkdown(v.view.state.doc, bridge)).toBe("\u200F**سلام**\n\n## \u200FHello\n\n- \u200Ftask\n");
    }
    run(v, "toggleDir", { dir: "auto" });
    expect(docToMarkdown(v.view.state.doc, bridge)).toBe("**سلام**\n\n## Hello\n\n- task\n");
  });

  it("uses the editor direction for a neutral block, and the content direction inside an island-only block", () => {
    const v = open(doc(p("123"), p(txt("فارسی", ["code"]))), { cursor: 1, options: { dir: "rtl" } });
    run(v, "toggleDir");
    expect(first(v).textContent).toBe("\u200E123");
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.atEnd(v.view.state.doc)));
    run(v, "toggleDir");
    expect(v.view.state.doc.lastChild!.textContent).toBe("\u200Fفارسی");
  });

  it("respects feature flags and readOnly", () => {
    const v = open(doc(p("x")), { cursor: 1, options: { features: { math: false, gfmTables: false } } });
    expect(canRunCommand(v.view.state, "inlineMath", v.h.ctx)).toBe(false);
    expect(run(v, "table")).toBe(false);
    v.h.setOptions({ features: { codeBlocks: false } });
    expect(canRunCommand(v.view.state, "mermaid", v.h.ctx)).toBe(false);
    expect(run(v, "mermaid")).toBe(false);
    v.h.setOptions({ readOnly: true });
    expect(run(v, "bold")).toBe(false);
    expect(canRunCommand(v.view.state, "toggleInvisibles", v.h.ctx)).toBe(true);
  });
});

describe("components", () => {
  const specs: MdxComponentSpec[] = [
    { name: "Note", kind: "flow", hasChildren: true, defaultChildren: "متن پیش‌فرض", props: { tone: { type: "string", default: "info" } } },
    { name: "Badge", kind: "text", hasChildren: true, defaultChildren: "new" },
  ];

  it("inserts flow components with parsed default children and default props", () => {
    const v = open(doc(p()), { cursor: 1, components: specs });
    expect(run(v, "component", { name: "Note" })).toBe(true);
    const node = first(v);
    expect(node.type.name).toBe("component_block");
    expect(node.attrs.props).toEqual({ tone: "info" });
    expect(node.textContent).toBe("متن پیش‌فرض");
  });

  it("inserts text components inline", () => {
    const v = open(doc(p("a")), { cursor: 2, components: specs });
    run(v, "component", { name: "Badge" });
    expect(first(v).child(1).type.name).toBe("component_inline");
    expect(first(v).child(1).attrs.children).toBe("new");
  });

  it("is unavailable for plain Markdown or without customJsx", () => {
    const v = open(doc(p()), { cursor: 1, components: specs });
    v.h.setOptions({ format: "md" } as never);
    expect(canRunCommand(v.view.state, "component", v.h.ctx)).toBe(false);
    expect(run(v, "component", { name: "Note" })).toBe(false);
  });
});

describe("tables", () => {
  const grid = () =>
    doc(table(tr(th("A"), th("B")), tr(td("1"), td("2"))), p());

  it("adds rows/columns and aligns whole columns", () => {
    const v = open(grid(), { cursor: 3 });
    run(v, "addRowAfter");
    expect(first(v).childCount).toBe(3);
    // Inserting above the header keeps GFM shape: header cells only in row 0.
    run(v, "addRowBefore");
    expect(first(v).firstChild!.firstChild!.type.name).toBe("table_header");
    expect(first(v).child(1).firstChild!.type.name).toBe("table_cell");
    run(v, "addColumnAfter");
    expect(first(v).firstChild!.childCount).toBe(3);
    run(v, "alignColumn", { align: "center" });
    const aligned: Array<string | null> = [];
    first(v).forEach((row) => aligned.push(row.firstChild!.attrs.align as string | null));
    expect(new Set(aligned)).toEqual(new Set(["center"]));
    expect(run(v, "deleteTable")).toBe(true);
    expect(first(v).type.name).toBe("paragraph");
  });

  it("deleting the only header row in a 1-row table removes the table", () => {
    const v = open(doc(table(tr(th("A"))), p()), { cursor: 3 });
    run(v, "deleteRow");
    expect(first(v).type.name).toBe("paragraph");
  });
});

describe("selection state", () => {
  it("reports direction, override, chars and lists", () => {
    const v = open(doc(p("سلام"), ul(li(p("x")))), { select: [1, 4] });
    const s = getSelectionState(v.view.state, v.h.ctx);
    expect(s.dir).toBe("rtl");
    expect(s.dirOverride).toBe("auto");
    expect(s.selectedChars).toBe(3);
    expect(s.empty).toBe(false);
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.create(v.view.state.doc, 10)));
    expect(getSelectionState(v.view.state, v.h.ctx).active.bulletList).toBe(true);
  });

  it("code blocks are LTR", () => {
    const v = open(doc(p("سلام"), code("x = 1")), { cursor: 9 });
    expect(getSelectionState(v.view.state, v.h.ctx).dir).toBe("ltr");
  });

  it("quotes and headings", () => {
    const v = open(doc(bq(h(2, "x"))), { cursor: 2 });
    const s = getSelectionState(v.view.state, v.h.ctx);
    expect(s.active.blockquote).toBe(true);
    expect(s.active.heading).toBe(2);
  });
});
