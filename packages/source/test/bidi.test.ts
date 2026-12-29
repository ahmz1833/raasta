import { afterEach, describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { baseDirection, bidiExtension, computeLineInfos, lineIsolates, moveCharVisually } from "../src/bidi.js";
import { fullTree, mkState } from "./helpers.js";

function dirs(doc: string, base: "rtl" | "ltr" = "rtl", features = {}) {
  const s = mkState(doc, features);
  return computeLineInfos(s, fullTree(s), 1, s.doc.lines, base);
}

describe("line direction", () => {
  const doc = [
    "---", //  1 front matter
    "title: سلام",
    "---",
    "",
    "# عنوان اصلی", //  5
    "",
    "This paragraph is English.",
    "",
    "```js",
    "// توضیح فارسی", // 10
    "const a = 1;",
    "",
    "```",
    "",
    "| عنوان | Name |", // 15
    "| --- | --- |",
    "| a | b |",
    "",
    "| LongColumnDescription | نام |",
    "| --- | --- |", // 20
    "| ۱ | سلام |",
    "",
    '<Callout type="info">',
    "متن داخل مؤلفه",
    "</Callout>", // 25
    "",
    "$$",
    "\\text{فارسی}",
    "$$",
    "", // 30
    "- مورد اول",
    "- ",
    "- 123",
    "",
    "> **Hello to the whole world** دنیا", // 35
    ">",
    "",
    "...",
  ].join("\n");
  const infos = dirs(doc);
  const at = (n: number) => infos[n - 1]!;

  it("forces front matter, fences, math and JSX tag lines LTR and mono", () => {
    for (const n of [1, 2, 3, 9, 10, 11, 12, 13, 23, 25, 27, 28, 29]) {
      expect(at(n), `line ${n}`).toEqual({ dir: "ltr", kind: "code" });
    }
  });

  it("detects prose past markdown prefixes", () => {
    expect(at(5)).toEqual({ dir: "rtl", kind: "heading", level: 1 });
    expect(at(7).dir).toBe("ltr");
    expect(at(24).dir).toBe("rtl");
    expect(at(35).dir).toBe("ltr");
  });

  it("follows the majority of the letters, not the first word", () => {
    expect(dirs("> - [ ] API برای برنامه", "ltr")[0]!.dir).toBe("rtl");
    expect(dirs("متن followed by an English sentence")[0]!.dir).toBe("ltr");
  });

  it("honours leading direction marks after Markdown prefixes over the RTL threshold", () => {
    expect(dirs("# \u200fEnglish heading", "ltr")[0]).toEqual({ dir: "rtl", kind: "heading", level: 1 });
    expect(dirs("> - [ ] \u200eمتن فارسی")[0]!.dir).toBe("ltr");
  });

  it("gives every row of a table the direction of its first strong row", () => {
    expect([15, 16, 17].map((n) => at(n).dir)).toEqual(["rtl", "rtl", "rtl"]);
    expect([19, 20, 21].map((n) => at(n).dir)).toEqual(["ltr", "ltr", "ltr"]);
    expect(at(16).kind).toBe("table");
  });

  it("lets neutral lines inherit within their block, else the base direction", () => {
    expect(at(32).dir).toBe("rtl"); // `- ` continues the Persian list
    expect(at(33).dir).toBe("rtl"); // digits only
    expect(at(36).dir).toBe("ltr"); // empty quote line after an LTR quote line
    expect(at(4).dir).toBe("rtl"); // blank line → base
    expect(at(38).dir).toBe("rtl");
    expect(dirs("\n\n...", "ltr").map((i) => i.dir)).toEqual(["ltr", "ltr", "ltr"]);
  });

  it("computes a window consistently with the whole document", () => {
    const s = mkState(doc);
    const part = computeLineInfos(s, fullTree(s), 32, 33, "ltr");
    expect(part.map((i) => i.dir)).toEqual(["rtl", "rtl"]);
  });

  it("treats lowercase HTML in plain markdown as an LTR block", () => {
    const md = dirs("<div>\nسلام\n</div>", "rtl", { customJsx: false });
    expect(md.map((i) => i.dir)).toEqual(["ltr", "ltr", "ltr"]);
  });
});

describe("isolated ranges", () => {
  function isolates(line: string) {
    const s = mkState(line);
    return lineIsolates(fullTree(s), line, 0).map((r) => line.slice(r.from, r.to));
  }
  it("isolates code, math, URLs, link destinations, JSX tags and expressions", () => {
    expect(isolates("متن `a (b)` و $x+1$ پایان")).toEqual(["`a (b)`", "$x+1$"]);
    expect(isolates("پیوند [سایت](https://x.com/a) اینجا")).toEqual(["(https://x.com/a)"]);
    expect(isolates("ببینید https://example.com/path را")).toEqual(["https://example.com/path"]);
    expect(isolates('سلام <Badge tone="red">نو</Badge> و {props.x}')).toEqual([
      '<Badge tone="red">',
      "</Badge>",
      "{props.x}",
    ]);
  });
  it("keeps LTR elements and shortcut operators together without crossing RTL content", () => {
    const keys = "<Kbd>Shift</Kbd> + <Kbd>Space</Kbd>";
    expect(isolates(`با کلید ${keys} ادامه دهید`)).toEqual([keys]);
    expect(isolates("متن <kbd>/</kbd> و <kbd>Tab</kbd>")).toEqual(["<kbd>/</kbd>", "<kbd>Tab</kbd>"]);
    expect(isolates("متن <b>سلام</b> با <i>ok</i>")).toEqual(["<b>", "</b>", "<i>ok</i>"]);
  });
  it("merges overlapping islands into one isolate", () => {
    expect(isolates("کد ``a `b` c`` تمام")).toEqual(["``a `b` c``"]);
  });
});

describe("visual two-step BiDi caret & boundary flag", () => {
  let activeView: EditorView | null = null;
  afterEach(() => {
    activeView?.destroy();
    activeView = null;
  });

  function mount(doc: string, dir: "rtl" | "ltr", anchor = 0) {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc,
        selection: EditorSelection.create([EditorSelection.cursor(anchor, anchor === 0 ? 1 : -1)]),
        extensions: [baseDirection.of(dir), bidiExtension()],
      }),
    });
    activeView = view;
    return view;
  }

  it("stops twice with opposing flags at both RTL↔LTR seams in سلامsaلام", () => {
    const view = mount("سلامsaلام", "rtl", 0);
    const trace: Array<{ head: number; assoc: number; flag: string | null }> = [];
    const record = () => {
      const m = view.state.selection.main;
      trace.push({ head: m.head, assoc: m.assoc, flag: view.dom.dataset.bidiFlag ?? null });
    };
    record();
    for (let i = 0; i < 20; i++) {
      const next = moveCharVisually(view, view.state.selection.main, true);
      if (next.eq(view.state.selection.main, true)) break;
      view.dispatch({ selection: EditorSelection.create([next]) });
      record();
    }
    expect(trace).toEqual([
      { head: 0, assoc: 1, flag: null },
      { head: 1, assoc: -1, flag: null },
      { head: 2, assoc: -1, flag: null },
      { head: 3, assoc: -1, flag: null },
      { head: 4, assoc: -1, flag: "right" },
      { head: 6, assoc: -1, flag: "left" },
      { head: 5, assoc: -1, flag: null },
      { head: 4, assoc: 1, flag: "right" },
      { head: 6, assoc: 1, flag: "left" },
      { head: 7, assoc: -1, flag: null },
      { head: 8, assoc: -1, flag: null },
      { head: 9, assoc: -1, flag: null },
    ]);

    // Walking backward (ArrowRight) reverses the exact sequence.
    const back: typeof trace = [];
    for (let i = 0; i < 20; i++) {
      const next = moveCharVisually(view, view.state.selection.main, false);
      if (next.eq(view.state.selection.main, true)) break;
      view.dispatch({ selection: EditorSelection.create([next]) });
      const m = view.state.selection.main;
      back.push({ head: m.head, assoc: m.assoc, flag: view.dom.dataset.bidiFlag ?? null });
    }
    expect(back).toEqual([...trace].reverse().slice(1));
  });

  it("attaches assoc=-1 and sets the expected flag when typing opposite-script characters", () => {
    // English inside Persian: سل|ام -> سلs|ام -> سلsa|ام => flag="left"
    const rtl = mount("سلام", "rtl", 2);
    rtl.dispatch({ changes: { from: 2, insert: "s" }, selection: EditorSelection.cursor(3), userEvent: "input.type" });
    expect(rtl.state.selection.main.assoc).toBe(-1);
    expect(rtl.dom.dataset.bidiFlag).toBe("left");
    rtl.dispatch({ changes: { from: 3, insert: "a" }, selection: EditorSelection.cursor(4), userEvent: "input.type" });
    expect(rtl.state.selection.main.assoc).toBe(-1);
    expect(rtl.dom.dataset.bidiFlag).toBe("left");
    rtl.destroy();
    activeView = null;

    // Persian inside English: sal|am -> salس|am -> salسل|am => flag="right"
    const ltr = mount("salam", "ltr", 3);
    ltr.dispatch({ changes: { from: 3, insert: "س" }, selection: EditorSelection.cursor(4), userEvent: "input.type" });
    expect(ltr.state.selection.main.assoc).toBe(-1);
    expect(ltr.dom.dataset.bidiFlag).toBe("right");
    ltr.dispatch({ changes: { from: 4, insert: "ل" }, selection: EditorSelection.cursor(5), userEvent: "input.type" });
    expect(ltr.state.selection.main.assoc).toBe(-1);
    expect(ltr.dom.dataset.bidiFlag).toBe("right");
  });

  it("keeps the caret on the LTR run edge when backspacing its first character inside RTL prose", () => {
    // Caret at `c|reate` (offset 6 inside LTR run `create` at 5..11) -> Backspace deletes `c` -> stays at (5, assoc=+1, flag="right").
    const view = mount("سلام create لام", "rtl", 6);
    view.dispatch({ changes: { from: 5, to: 6 }, selection: EditorSelection.cursor(5), userEvent: "delete.backward" });
    expect(view.state.selection.main.head).toBe(5);
    expect(view.state.selection.main.assoc).toBe(1);
    expect(view.dom.dataset.bidiFlag).toBe("right");
  });

  const press = (view: EditorView, key: string, init: KeyboardEventInit = {}) =>
    view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  const main = (view: EditorView) => {
    const { anchor, head, assoc } = view.state.selection.main;
    return { anchor, head, assoc };
  };

  it("exposes the arrow's side and growth direction independently", () => {
    const view = mount("سلامsaلام", "rtl", 0);
    const seen: string[] = [];
    for (let i = 0; i < 11; i++) {
      press(view, "ArrowLeft");
      const { bidiFlag, bidiDir } = view.dom.dataset;
      if (bidiFlag) seen.push(`${bidiFlag}:${bidiDir}`);
    }
    expect(seen).toEqual(["right:rtl", "left:ltr", "right:ltr", "left:rtl"]);
  });

  it("deletes at a paragraph edge without falling into the embedded run", () => {
    const view = mount("سلام دنیا cd", "rtl", 0);
    view.dispatch({ selection: EditorSelection.cursor(12, 1) });
    view.dispatch({
      changes: { from: 11, to: 12 },
      selection: EditorSelection.cursor(11),
      userEvent: "delete.backward",
    });
    expect(main(view)).toMatchObject({ head: 11, assoc: 1 });
    expect(view.dom.dataset.bidiDir).toBe("rtl");
  });

  it("holds direction across empty lines and stops a held key at a direction change", () => {
    const view = mount("متن\n\nفارسی\n\nEnglish", "ltr", 0);
    const heads: number[] = [];
    for (let i = 0; i < 30; i++) {
      press(view, "ArrowLeft", { repeat: i > 0 });
      heads.push(main(view).head);
    }
    expect([...new Set(heads)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(heads.at(-1)).toBe(12);
  });
});
