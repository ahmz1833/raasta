import { afterEach, describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { bidiKey, computeDirections } from "../bidi.js";
import { schema } from "../../schema.js";
import { bq, code, doc, h, li, makeView, p, pd, table, td, th, tr, txt, ul, type TestView } from "./harness.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});

const dirs = (d: ReturnType<typeof doc>, base: "rtl" | "ltr" = "rtl") =>
  computeDirections(d, base).map((x) => `${x.type}:${x.dir}`);

describe("block direction", () => {
  it("uses the first strong character", () => {
    expect(dirs(doc(p("Hello سلام"), p("سلام Hello")), "rtl")).toEqual(["paragraph:ltr", "paragraph:rtl"]);
  });

  it("empty lines inherit from the previous block (no flip to LTR)", () => {
    expect(dirs(doc(p("سلام"), p(), p("123")), "ltr")).toEqual(["paragraph:rtl", "paragraph:rtl", "paragraph:rtl"]);
  });

  it("falls back to options.dir at the top", () => {
    expect(dirs(doc(p(), p("x")), "rtl")).toEqual(["paragraph:rtl", "paragraph:ltr"]);
  });

  it("ignores inline code, math and images; link text counts", () => {
    const math = schema.nodes.math_inline!.create({ tex: "x" });
    expect(dirs(doc(p(txt("const", ["code"]), " سلام")), "ltr")).toEqual(["paragraph:rtl"]);
    expect(dirs(doc(p(math, " سلام")), "ltr")).toEqual(["paragraph:rtl"]);
    const link = schema.marks.link!.create({ href: "https://x.com" });
    expect(dirs(doc(p(schema.text("پیوند", [link]))), "ltr")).toEqual(["paragraph:rtl"]);
  });

  it("explicit dir wins and is inherited by following empty lines", () => {
    expect(dirs(doc(pd("ltr", "سلام"), p()), "rtl")).toEqual(["paragraph:ltr", "paragraph:ltr"]);
  });

  it("code blocks are transparent for inheritance", () => {
    expect(dirs(doc(p("سلام"), code("let x"), p()), "ltr")).toEqual(["paragraph:rtl", "paragraph:rtl"]);
  });

  it("containers: lists, items and quotes", () => {
    expect(dirs(doc(ul(li(p("یک")), li(p()))), "ltr")).toEqual([
      "bullet_list:rtl",
      "list_item:rtl",
      "paragraph:rtl",
      "list_item:rtl",
      "paragraph:rtl",
    ]);
    expect(dirs(doc(bq(h(1, "English"))), "rtl")).toEqual(["blockquote:ltr", "heading:ltr"]);
  });

  it("tables follow the header; cells resolve individually without sibling inheritance", () => {
    const d = doc(table(tr(th("نام"), th("name")), tr(td("code"), td())));
    expect(dirs(d, "ltr")).toEqual([
      "table:rtl",
      "table_header:rtl",
      "table_header:ltr",
      "table_cell:ltr",
      "table_cell:rtl",
    ]);
  });
});

describe("bidi plugin", () => {
  it("decorates DOM nodes with dir and updates incrementally", () => {
    const v = (tv = makeView(doc(p("سلام"), p()), { options: { dir: "ltr" }, cursor: 7 }));
    const ps = () => [...v.view.dom.querySelectorAll("p")].map((e) => e.getAttribute("dir"));
    expect(ps()).toEqual(["rtl", "rtl"]);
    v.type("Hi");
    expect(ps()).toEqual(["rtl", "ltr"]);
    // Change the first paragraph: the second (now strong LTR) keeps its own direction.
    v.view.dispatch(v.view.state.tr.insertText("A", 1));
    expect(ps()).toEqual(["ltr", "ltr"]);
  });

  it("incremental state matches a full rebuild after random edits", () => {
    const v = (tv = makeView(doc(p("سلام"), p(), ul(li(p("x")), li(p()))), { options: { dir: "ltr" }, cursor: 1 }));
    const edits = ["A", "ب", "", "1"];
    for (const [i, ch] of edits.entries()) {
      const state = v.view.state;
      const pos = Math.min(1 + i * 3, state.doc.content.size - 1);
      const sel = TextSelection.near(state.doc.resolve(pos));
      const t = state.tr.setSelection(sel);
      if (ch) t.insertText(ch);
      else t.delete(1, 2);
      v.view.dispatch(t);
    }
    const inc = bidiKey.getState(v.view.state)!.decos.find().map((d) => `${d.from}-${d.to}:${(d.spec as { rstDir: string }).rstDir}`).sort();
    const fresh = EditorState.create({ doc: v.view.state.doc, plugins: v.view.state.plugins });
    const full = bidiKey.getState(fresh)!.decos.find().map((d) => `${d.from}-${d.to}:${(d.spec as { rstDir: string }).rstDir}`).sort();
    expect(inc).toEqual(full);
  });

  it("rebuilds when options.dir changes", () => {
    const v = (tv = makeView(doc(p()), { options: { dir: "ltr" } }));
    expect(v.view.dom.querySelector("p")!.getAttribute("dir")).toBe("ltr");
    v.h.setOptions({ dir: "rtl" });
    v.view.dispatch(v.view.state.tr);
    expect(v.view.dom.querySelector("p")!.getAttribute("dir")).toBe("rtl");
  });
});
