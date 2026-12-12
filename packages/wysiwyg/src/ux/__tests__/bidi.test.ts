import { afterEach, describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { bidiKey, computeDirections, isUrlLinkText, leadingBlockDirMark } from "../bidi.js";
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
  it("uses the RTL share across text and formatting regardless of letter order", () => {
    const blocks = doc(
      p("Hello سلام"), p("سلام Hello"), p("سلام دنیا Hello"), p("Hello world سلام"),
      p("Hello ", txt("سلام", ["em"]), " دنیا"), p("سلام test"), p("test سلام"),
    );
    expect(dirs(blocks)).toEqual(["paragraph:rtl", "paragraph:rtl", "paragraph:rtl", "paragraph:ltr", "paragraph:rtl", "paragraph:rtl", "paragraph:rtl"]);
  });

  it("gives a leading control run priority over prose and legacy attrs, stopping at inline atoms", () => {
    const marked = pd("rtl", txt("\u200E", ["em"]), "\u200F\u061Cسلام");
    expect(leadingBlockDirMark(marked)).toEqual({ dir: "ltr", len: 3 });
    expect(dirs(doc(marked, p("\u200FEnglish"), p("\u061CHello")))).toEqual(["paragraph:ltr", "paragraph:rtl", "paragraph:rtl"]);
    expect(leadingBlockDirMark(p(schema.nodes.hard_break!.create(), "\u200E"))).toBeNull();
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

  it("resolves isolated code, math and URL labels as LTR, excluding them from the prose count", () => {
    const link = schema.marks.link!.create({ href: "https://example.org/كتاب" });
    const label = [schema.text("example.org/", [link]), schema.text("كتاب", [link, schema.marks.em!.create()])];
    const math = schema.nodes.math_inline!.create({ tex: "x" });
    expect(dirs(doc(p("سلام ", ...label), p(...label), p(txt("سلام", ["code"])), p(math)))).toEqual([
      "paragraph:rtl", "paragraph:ltr", "paragraph:ltr", "paragraph:ltr",
    ]);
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
    v.view.dispatch(v.view.state.tr.insertText("Hello world", 1));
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
    const inc = bidiKey
      .getState(v.view.state)!
      .decos.find()
      .map((d) => `${d.from}-${d.to}:${(d.spec as { rstDir: string }).rstDir}`)
      .sort();
    const fresh = EditorState.create({ doc: v.view.state.doc, plugins: v.view.state.plugins });
    const full = bidiKey
      .getState(fresh)!
      .decos.find()
      .map((d) => `${d.from}-${d.to}:${(d.spec as { rstDir: string }).rstDir}`)
      .sort();
    expect(inc).toEqual(full);
  });

  it("rebuilds when options.dir changes", () => {
    const v = (tv = makeView(doc(p()), { options: { dir: "ltr" } }));
    expect(v.view.dom.querySelector("p")!.getAttribute("dir")).toBe("ltr");
    v.h.setOptions({ dir: "rtl" });
    v.view.dispatch(v.view.state.tr);
    expect(v.view.dom.querySelector("p")!.getAttribute("dir")).toBe("rtl");
  });

  it("decorates bare URL and URL-text links as LTR isolates without affecting descriptive links", () => {
    const urlLink = schema.marks.link!.create({ href: "https://example.com/path" });
    const bareHost = schema.marks.link!.create({ href: "https://raasta.ir/" });
    const persianLink = schema.marks.link!.create({ href: "https://raasta.ir" });
    const v = (tv = makeView(
      doc(
        p(
          "متن ",
          schema.text("https://example.com/path", [urlLink]),
          " و ",
          schema.text("raasta.ir", [bareHost]),
          " و ",
          schema.text("مستندات راستا", [persianLink]),
        ),
      ),
      { options: { dir: "rtl" } },
    ));
    const isolates = [...v.view.dom.querySelectorAll("a .rst-ltr-isolate")];
    expect(isolates.map((el) => [el.textContent, el.getAttribute("dir")])).toEqual([
      ["https://example.com/path", "ltr"],
      ["raasta.ir", "ltr"],
    ]);
    expect(v.view.dom.querySelectorAll("a")).toHaveLength(3);
    // Block direction stays RTL and computeDirections still reports only block decorations.
    expect(computeDirections(v.view.state.doc, "rtl").map((x) => `${x.type}:${x.dir}`)).toEqual(["paragraph:rtl"]);
  });

  it("updates URL isolate decorations incrementally when marks change", () => {
    const link = schema.marks.link!.create({ href: "https://example.com" });
    const v = (tv = makeView(doc(p("متن https://example.com پایان")), { options: { dir: "rtl" } }));
    expect(v.view.dom.querySelectorAll(".rst-ltr-isolate")).toHaveLength(0);
    v.view.dispatch(v.view.state.tr.addMark(5, 24, link));
    expect(v.view.dom.querySelectorAll(".rst-ltr-isolate")).toHaveLength(1);
    v.view.dispatch(v.view.state.tr.removeMark(5, 24, schema.marks.link!));
    expect(v.view.dom.querySelectorAll(".rst-ltr-isolate")).toHaveLength(0);
  });

  it("classifies URL link texts accurately", () => {
    expect(isUrlLinkText("https://example.com/path", "https://example.com/path")).toBe(true);
    expect(isUrlLinkText("www.example.com", "http://www.example.com")).toBe(true);
    expect(isUrlLinkText("user@example.com", "mailto:user@example.com")).toBe(true);
    expect(isUrlLinkText("mailto:user@example.com", "mailto:user@example.com")).toBe(true);
    expect(isUrlLinkText("tel:+982112345678", "tel:+982112345678")).toBe(true);
    expect(isUrlLinkText("example.com/docs", "https://example.com/docs")).toBe(true);
    expect(isUrlLinkText("پیوند", "https://example.com")).toBe(false);
    expect(isUrlLinkText("Click here", "https://example.com")).toBe(false);
    expect(isUrlLinkText("example", "https://example.com")).toBe(false);
  });

  it("steps logically across LTR islands in an RTL paragraph in both directions", () => {
    const v = (tv = makeView(doc(p("آغاز ", txt("const x", ["code"]), " و React و ۱۴۰۳ و 2024")), {
      options: { dir: "rtl" },
      cursor: 1,
    }));
    const endPos = 1 + v.view.state.doc.firstChild!.content.size;
    const forward: number[] = [v.view.state.selection.from];
    while (v.press("ArrowLeft")) forward.push(v.view.state.selection.from);
    expect(forward).toEqual(Array.from({ length: endPos }, (_, i) => i + 1));

    const backward: number[] = [v.view.state.selection.from];
    while (v.press("ArrowRight")) backward.push(v.view.state.selection.from);
    expect(backward).toEqual(Array.from({ length: endPos }, (_, i) => endPos - i));
  });

  it("steps logically across RTL words in an LTR paragraph and preserves grapheme clusters", () => {
    const v = (tv = makeView(doc(p("Hi می‌خواهم welcome to our project")), { options: { dir: "ltr" }, cursor: 1 }));
    const visited: number[] = [v.view.state.selection.from];
    while (v.press("ArrowRight")) visited.push(v.view.state.selection.from);
    // A letter joined with ZWNJ is stepped as a single grapheme cluster (offset 4 -> 6, i.e. pos 5 -> 7).
    expect(visited).toContain(5);
    expect(visited).not.toContain(6);
    expect(visited).toContain(7);
    expect(visited.at(-1)).toBe(1 + v.view.state.doc.firstChild!.content.size);
  });

  it("defers to native arrows on pure paragraphs, modifiers, range selections, boundaries and inline atoms", () => {
    const pure = (tv = makeView(doc(p("سلام دنیا")), { options: { dir: "rtl" }, cursor: 2 }));
    expect(pure.press("ArrowLeft")).toBe(false);
    pure.destroy();

    const mixed = (tv = makeView(doc(p("سلام ", schema.nodes.math_inline!.create({ tex: "x" }), " code")), {
      options: { dir: "rtl" },
      cursor: 1,
    }));
    // Start boundary going backward.
    expect(mixed.press("ArrowRight")).toBe(false);
    // Shift+ArrowLeft is left to native selection extension.
    expect(mixed.press("ArrowLeft", { shift: true })).toBe(false);
    // Right before math_inline atom (pos 6).
    mixed.view.dispatch(mixed.view.state.tr.setSelection(TextSelection.create(mixed.view.state.doc, 6)));
    expect(mixed.press("ArrowLeft")).toBe(false);
    // Non-empty selection is not intercepted.
    mixed.view.dispatch(mixed.view.state.tr.setSelection(TextSelection.create(mixed.view.state.doc, 1, 5)));
    expect(mixed.press("ArrowLeft")).toBe(false);
  });
});
