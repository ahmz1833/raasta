import { afterEach, describe, expect, it } from "vitest";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { bidiKey, computeDirections, isUrlLinkText, leadingBlockDirMark, moveVisualHorizontal } from "../bidi.js";
import { schema } from "../../schema.js";
import { bq, code, doc, h, li, makeView, p, pd, table, td, th, tr, txt, ul, type TestView } from "./harness.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});

/** Press an arrow and report whether the caret moved; the key is consumed even at the document edge. */
const moves = (v: TestView, key: string): boolean => {
  const before = v.view.state.selection;
  return v.press(key) && !v.view.state.selection.eq(before);
};

const dirs = (d: ReturnType<typeof doc>, base: "rtl" | "ltr" = "rtl") =>
  computeDirections(d, base).map((x) => `${x.type}:${x.dir}`);

describe("block direction", () => {
  it("uses the RTL share across text and formatting regardless of letter order", () => {
    const blocks = doc(
      p("Hello سلام"),
      p("سلام Hello"),
      p("سلام دنیا Hello"),
      p("Hello world سلام"),
      p("Hello ", txt("سلام", ["em"]), " دنیا"),
      p("سلام test"),
      p("test سلام"),
    );
    expect(dirs(blocks)).toEqual([
      "paragraph:rtl",
      "paragraph:rtl",
      "paragraph:rtl",
      "paragraph:ltr",
      "paragraph:rtl",
      "paragraph:rtl",
      "paragraph:rtl",
    ]);
  });

  it("gives a leading control run priority over prose and legacy attrs, stopping at inline atoms", () => {
    const marked = pd("rtl", txt("\u200E", ["em"]), "\u200F\u061Cسلام");
    expect(leadingBlockDirMark(marked)).toEqual({ dir: "ltr", len: 3 });
    expect(dirs(doc(marked, p("\u200FEnglish"), p("\u061CHello")))).toEqual([
      "paragraph:ltr",
      "paragraph:rtl",
      "paragraph:rtl",
    ]);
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
      "paragraph:rtl",
      "paragraph:ltr",
      "paragraph:ltr",
      "paragraph:ltr",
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

  it("steps visually across سلامsaلام with two stops and opposing flags at each RTL↔LTR seam", () => {
    const v = (tv = makeView(doc(p("سلامsaلام")), { options: { dir: "rtl" }, cursor: 1 }));
    const snap = () => {
      const c = bidiKey.getState(v.view.state)?.caret;
      return {
        offset: v.view.state.selection.from - 1,
        assoc: c?.assoc ?? null,
        flag: v.view.dom.dataset.bidiFlag ?? null,
      };
    };
    const forward = [snap()];
    while (moves(v, "ArrowLeft")) forward.push(snap());
    expect(forward).toEqual([
      { offset: 0, assoc: 1, flag: null },
      { offset: 1, assoc: -1, flag: null },
      { offset: 2, assoc: -1, flag: null },
      { offset: 3, assoc: -1, flag: null },
      { offset: 4, assoc: -1, flag: "right" },
      { offset: 6, assoc: -1, flag: "left" },
      { offset: 5, assoc: -1, flag: null },
      { offset: 4, assoc: 1, flag: "right" },
      { offset: 6, assoc: 1, flag: "left" },
      { offset: 7, assoc: -1, flag: null },
      { offset: 8, assoc: -1, flag: null },
      { offset: 9, assoc: -1, flag: null },
    ]);

    const backward = [snap()];
    while (moves(v, "ArrowRight")) backward.push(snap());
    expect(backward).toEqual([...forward].reverse());
  });

  it("sets left/right boundary flags when typing opposite-script characters inside prose", () => {
    // English typed inside Persian: سل|ام -> سلs|ام -> سلsa|ام (flag = "left")
    const rtl = (tv = makeView(doc(p("سلام")), { options: { dir: "rtl" }, cursor: 3 }));
    rtl.type("s");
    expect(rtl.view.dom.dataset.bidiFlag).toBe("left");
    expect(bidiKey.getState(rtl.view.state)?.caret?.assoc).toBe(-1);
    rtl.type("a");
    expect(rtl.view.dom.dataset.bidiFlag).toBe("left");
    expect(rtl.view.state.doc.firstChild!.textContent).toBe("سلsaام");
    rtl.destroy();
    tv = null;

    // Persian typed inside English: sal|am -> salس|am -> salسل|am (flag = "right")
    const ltr = (tv = makeView(doc(p("salam")), { options: { dir: "ltr" }, cursor: 4 }));
    ltr.type("س");
    expect(ltr.view.dom.dataset.bidiFlag).toBe("right");
    expect(bidiKey.getState(ltr.view.state)?.caret?.assoc).toBe(-1);
    ltr.type("ل");
    expect(ltr.view.dom.dataset.bidiFlag).toBe("right");
    expect(ltr.view.state.doc.firstChild!.textContent).toBe("salسلam");
  });

  it("steps visually across LTR islands (code, English, digits) in both directions without losing offsets", () => {
    const v = (tv = makeView(doc(p("آغاز ", txt("const x", ["code"]), " و React و ۱۴۰۳ و 2024 پایان")), {
      options: { dir: "rtl" },
      cursor: 1,
    }));
    const endPos = 1 + v.view.state.doc.firstChild!.content.size;
    const forward: number[] = [v.view.state.selection.from];
    while (moves(v, "ArrowLeft")) forward.push(v.view.state.selection.from);
    expect(forward.at(-1)).toBe(endPos);
    const seenForward = new Set(forward);
    for (let pos = 1; pos <= endPos; pos++) expect(seenForward.has(pos)).toBe(true);
    // Inside `const x` (offsets 5..12 -> pos 6..13), stepping visually left goes backward logically: 12, 11, 10, 9, 8, 7.
    const codeInterior = forward.filter((pos) => pos > 6 && pos < 13);
    expect(codeInterior).toEqual([12, 11, 10, 9, 8, 7]);

    const backward: number[] = [v.view.state.selection.from];
    while (moves(v, "ArrowRight")) backward.push(v.view.state.selection.from);
    expect(backward).toEqual([...forward].reverse());
  });

  it("aligns storedMarks with the attached side of an inline code BiDi seam", () => {
    const v = (tv = makeView(doc(p("سلام ", txt("ab", ["code"]), " دنیا")), { options: { dir: "rtl" }, cursor: 1 }));
    // Walk to seam right of `ab`: stop A is (5, -1, flag="right", prose), stop B is (7, -1, flag="left", code).
    for (let i = 0; i < 5; i++) expect(v.press("ArrowLeft")).toBe(true);
    expect(v.view.dom.dataset.bidiFlag).toBe("right");
    expect(v.view.state.storedMarks?.some((m) => m.type.spec.code) ?? false).toBe(false);
    // Next ArrowLeft switches to code side (flag="left") with code mark active.
    expect(v.press("ArrowLeft")).toBe(true);
    expect(v.view.dom.dataset.bidiFlag).toBe("left");
    expect(v.view.state.storedMarks?.some((m) => m.type.spec.code)).toBe(true);
  });

  it.each([false, true])("types outside inline code when a row starts right after it (by word: %s)", (word) => {
    const v = (tv = makeView(doc(p("سلام ", txt("ab-", ["code"]), "دنیا خوب")), { options: { dir: "rtl" }, cursor: 1 }));
    // Rows: "سلام ab-" and "دنیا خوب".
    const sameRow = (a: number, b: number) => a < 9 === b < 9;
    const press = (key: "ArrowLeft" | "ArrowRight") =>
      v.view.dispatch(moveVisualHorizontal(v.view.state, key, "rtl", { word, sameRow }) as Transaction);
    v.view.dispatch(v.view.state.tr.setSelection(TextSelection.create(v.view.state.doc, 11)));
    while (v.view.state.selection.head !== 9) press("ArrowRight");
    v.type("ژ");
    expect(v.view.state.doc.nodeAt(9)!.marks).toEqual([]);
  });

  it("keeps non-inclusive link marks active across consecutive keystrokes at the inside-link BiDi seam", () => {
    const link = schema.marks.link!.create({ href: "https://example.com" });
    const v = (tv = makeView(doc(p("سلام ", schema.text("sa", [link]), " لام")), {
      options: { dir: "rtl" },
      cursor: 1,
    }));
    // 6 ArrowLeft presses land on the inside-link stop (7, -1, flag="left") right after "sa".
    for (let i = 0; i < 6; i++) expect(v.press("ArrowLeft")).toBe(true);
    expect(v.view.dom.dataset.bidiFlag).toBe("left");
    v.type("x");
    v.type("y");
    const linkTexts: string[] = [];
    v.view.state.doc.firstChild!.forEach((child) => {
      if (child.isText && child.marks.some((m) => m.type.name === "link")) linkTexts.push(child.text!);
    });
    expect(linkTexts.join("")).toBe("saxy");
  });

  it("handles arrow stepping when an inline-code-only LTR block contains Persian text", () => {
    const v = (tv = makeView(doc(p(txt("سلام", ["code"]))), { options: { dir: "ltr" }, cursor: 1 }));
    // LTR block: paragraph edge, then the visual left end of the Persian text, then inwards.
    for (let i = 0; i < 3; i++) expect(v.press("ArrowRight")).toBe(true);
    v.type("sa");
    expect(v.view.state.doc.firstChild!.textContent).toBe("سلsaام");
    expect(v.view.dom.dataset.bidiFlag).toBe("left");
  });

  it("keeps the caret at the LTR start edge when backspacing the first character of an embedded LTR run", () => {
    const v = (tv = makeView(doc(p("سلام ", txt("create", ["code"]), " لام")), { options: { dir: "rtl" }, cursor: 7 }));
    // Pos 7 = after `c` inside `create`; deleting `c` (pos 6..7) lands on pos 6 with assoc=+1 (LTR edge), not assoc=-1 (RTL edge).
    v.view.dispatch(v.view.state.tr.delete(6, 7));
    expect(v.view.state.selection.from).toBe(6);
    expect(bidiKey.getState(v.view.state)?.caret).toMatchObject({ assoc: 1, runDir: "ltr", flag: "right" });
  });

  it("steps visually across RTL words in an LTR paragraph and preserves grapheme clusters", () => {
    const v = (tv = makeView(doc(p("Hi می‌خواهم welcome to our project")), { options: { dir: "ltr" }, cursor: 1 }));
    const visited: number[] = [v.view.state.selection.from];
    while (moves(v, "ArrowRight")) visited.push(v.view.state.selection.from);
    // A letter joined with ZWNJ is stepped as a single grapheme cluster (offset 4 <-> 6, i.e. pos 5 <-> 7).
    expect(visited).toContain(5);
    expect(visited).not.toContain(6);
    expect(visited).toContain(7);
    expect(visited.at(-1)).toBe(1 + v.view.state.doc.firstChild!.content.size);
  });

  it("steps across inline math atoms visually and defers on pure paragraphs, modifiers, range selections and boundaries", () => {
    const pure = (tv = makeView(doc(p("سلام دنیا")), { options: { dir: "rtl" }, cursor: 2 }));
    expect(pure.press("ArrowLeft")).toBe(false);
    pure.destroy();

    const mixed = (tv = makeView(doc(p("سلام ", schema.nodes.math_inline!.create({ tex: "x" }), " code")), {
      options: { dir: "rtl" },
      cursor: 1,
    }));
    // Consumed at the document start: native motion would step back into the line.
    expect(moves(mixed, "ArrowRight")).toBe(false);
    expect(mixed.press("ArrowRight")).toBe(true);
    // Shift extends through the same visual stops.
    expect(mixed.press("ArrowLeft", { shift: true })).toBe(true);
    expect(mixed.view.state.selection).toMatchObject({ anchor: 1, head: 2 });
    // Stepping across math_inline atom (pos 6) advances visually instead of stalling.
    mixed.view.dispatch(mixed.view.state.tr.setSelection(TextSelection.create(mixed.view.state.doc, 6)));
    expect(mixed.press("ArrowLeft")).toBe(true);
    // Collapsing a range stays native.
    mixed.view.dispatch(mixed.view.state.tr.setSelection(TextSelection.create(mixed.view.state.doc, 1, 5)));
    expect(mixed.press("ArrowLeft")).toBe(false);
  });

  const caretOf = (v: TestView) => {
    const { pos, assoc, flag, runDir } = bidiKey.getState(v.view.state)!.caret!;
    return { pos, assoc, flag, runDir };
  };

  it("Home/End select the paragraph edge outside an opposite-direction run", () => {
    const v = (tv = makeView(doc(p("ab سلام دنیا cd")), { options: { dir: "rtl" }, cursor: 5 }));
    expect(v.press("Home")).toBe(true);
    expect(caretOf(v)).toEqual({ pos: 1, assoc: -1, flag: "right", runDir: "rtl" });
    expect(v.press("End")).toBe(true);
    expect(caretOf(v)).toEqual({ pos: 16, assoc: 1, flag: "left", runDir: "rtl" });
    expect(v.press("Home", { shift: true })).toBe(true);
    expect(v.view.state.selection).toMatchObject({ anchor: 16, head: 1 });
  });

  it("types unformatted text at a paragraph edge next to a formatted run", () => {
    const v = (tv = makeView(doc(p("سلام دنیا ", txt("cd", ["strong"]))), { options: { dir: "rtl" }, cursor: 1 }));
    v.press("End");
    v.type("x");
    v.press("ArrowRight");
    const last = v.view.state.doc.firstChild!.lastChild!;
    expect(last.text).toBe("x");
    expect(last.marks).toHaveLength(0);
  });

  it("lets a held arrow cross forward into an opposite-direction block but never back", () => {
    const v = (tv = makeView(doc(p("English text"), p("متن فارسی"), p("English end")), {
      options: { dir: "ltr" },
      cursor: 13,
    }));
    const first = v.view.state.doc.firstChild!.nodeSize;
    expect(v.press("ArrowRight", { repeat: true })).toBe(true);
    expect(v.view.state.selection.head).toBe(first + 1);
    expect(v.press("ArrowRight", { repeat: true })).toBe(true);
    expect(v.press("ArrowRight", { repeat: true, shift: true })).toBe(true);
    expect(v.view.state.selection).toMatchObject({ anchor: first + 1, head: first + 1 });
    // A deliberate new press still goes back.
    expect(v.press("ArrowRight")).toBe(true);
    expect(v.view.state.selection.head).toBe(13);
  });
});
