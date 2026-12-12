import { describe, expect, it } from "vitest";
import { computeLineInfos, lineIsolates } from "../src/bidi.js";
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
    "| ColumnDescription | مقدار |",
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
    "> **Hello world** دنیا", // 35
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

  it("uses the RTL share even when the first word is English", () => {
    expect(dirs("> - [ ] API برای برنامه", "ltr")[0]!.dir).toBe("rtl");
    expect(dirs("متن in English")[0]!.dir).toBe("ltr");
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
    expect(isolates('سلام <Badge tone="red">نو</Badge> و {props.x}')).toEqual(['<Badge tone="red">', "</Badge>", "{props.x}"]);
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
