import { describe, expect, it } from "vitest";
import {
  LRM,
  RLM,
  applyLeadingDirMark,
  applyLineDirectionMark,
  blockPrefixLength,
  countStrongDirections,
  detectDirection,
  detectLineDirection,
  detectDocumentDirection,
  detectMajorityDirection,
  detectSourceLineDirections,
  findLtrIslands,
  hasRtl,
  leadingDirMark,
  nextDirectionOverride,
  resolveDirection,
  stripBlockPrefix,
  stripLeadingDirMarks,
  strongDirection,
} from "../src/index.js";

const islands = (line: string) => findLtrIslands(line).map((r) => line.slice(r.from, r.to));

describe("strongDirection", () => {
  it("classifies characters", () => {
    expect(strongDirection("س".codePointAt(0)!)).toBe("rtl");
    expect(strongDirection("a".codePointAt(0)!)).toBe("ltr");
    expect(strongDirection("۱".codePointAt(0)!)).toBeNull();
    expect(strongDirection("1".codePointAt(0)!)).toBeNull();
    expect(strongDirection("«".codePointAt(0)!)).toBeNull();
    expect(strongDirection("،".codePointAt(0)!)).toBeNull();
    expect(strongDirection("🎉".codePointAt(0)!)).toBeNull();
    expect(strongDirection(0x200f)).toBe("rtl");
    expect(strongDirection(0x200e)).toBe("ltr");
  });
  it("detects first strong and presence of RTL", () => {
    expect(detectDirection("123 «سلام» abc")).toBe("rtl");
    expect(detectDirection("🎉 hi")).toBe("ltr");
    expect(hasRtl("abc ۱۲۳")).toBe(false);
    expect(hasRtl("abc س")).toBe(true);
    expect(resolveDirection("auto", "۱۲۳", "rtl")).toBe("rtl");
    expect(resolveDirection("ltr", "سلام", "rtl")).toBe("ltr");
  });
});

describe("blockPrefixLength / stripBlockPrefix", () => {
  it.each([
    ["# سلام", "سلام"],
    ["###### x", "x"],
    ["> > نقل", "نقل"],
    ["- [ ] کار", "کار"],
    ["  1. اول", "اول"],
    ["- > - [x] تو در تو", "تو در تو"],
    ["> [!note]+ عنوان", "عنوان"],
    ["> [!WARNING]", ""],
    ["[^1]: پانویس", "پانویس"],
    ["**پررنگ**", "**پررنگ**"],
    ["-متن", "-متن"],
    ["۱. متن", "۱. متن"],
    ["#hashtag", "#hashtag"],
  ])("%s", (line, rest) => {
    expect(stripBlockPrefix(line)).toBe(rest);
    expect(blockPrefixLength(line)).toBe(line.length - rest.length);
  });
});

describe("findLtrIslands", () => {
  it("finds code, math, URLs, tags and expressions", () => {
    expect(islands("متن `code` و $x^2$ و [پیوند](https://a.com) و https://fa.wikipedia.org/wiki/ایران، بعد")).toEqual([
      "`code`",
      "$x^2$",
      "(https://a.com)",
      "https://fa.wikipedia.org/wiki/ایران",
    ]);
    expect(islands('<Note title="سلام"> متن {x} </Note>')).toEqual(['<Note title="سلام">', "{x}", "</Note>"]);
    expect(islands("<>x</>")).toEqual(["<>", "</>"]);
  });
  it("ignores escaped delimiters", () => {
    expect(islands("\\{x\\} و \\`a\\` و \\$5 و \\<b>")).toEqual([]);
  });
});

describe("detectLineDirection", () => {
  it.each([
    ["**سلام** دنیا world", "rtl"],
    ["**سلام** دنیای world", "rtl"],
    ["**Hello** دنیای فارسی", "rtl"],
    ["[لینک](https://x.com) متن", "rtl"],
    ["[link](https://x.com) متن فارسی", "rtl"],
    ["[React](https://react.dev) یک کتابخانهٔ فارسی است", "rtl"],
    ["React یک کتابخانهٔ فارسی است", "rtl"],
    ["Hello دنیا، این یک متن فارسی است", "rtl"],
    ["![image](x.png) متن فارسی", "rtl"],
    ["![تصویر](x.png) English text", "ltr"],
    ["`npm i` را اجرا کنید", "rtl"],
    ['<Tag prop="x"> سلام', "rtl"],
    ['<Note title="سلام">', "ltr"],
    ["۱. اول", "rtl"],
    ["1. اول", "rtl"],
    ["| ستون | col |", "rtl"],
    ["| col | ستون |", "rtl"],
    ["| column | ستون فارسی |", "rtl"],
    ["$x$ برابر است با", "rtl"],
    ["$E=mc^2$ قانون انیشتین است", "rtl"],
    ["https://fa.wikipedia.org/wiki/ایران متن", "rtl"],
    ["https://fa.wikipedia.org/wiki/ایران", "ltr"],
    ["🎉 جشن", "rtl"],
    ["«سلام» گفت", "rtl"],
    ["> [!note] عنوان", "rtl"],
    ["> [!note] Title", "ltr"],
    ["- [x] کار", "rtl"],
    ["{/* note */} متن", "rtl"],
    [`${RLM}React docs`, "rtl"],
    [`${LRM}سلام دنیا`, "ltr"],
    [`# ${LRM}سلام دنیا`, "ltr"],
    [`- [x] ${RLM}Task item`, "rtl"],
    [`> [!note] ${LRM}عنوان`, "ltr"],
  ])("%s → %s", (line, dir) => {
    expect(detectLineDirection(line)).toBe(dir);
  });

  it("switches only above 30% RTL across inline markup and whole documents", () => {
    expect(detectLineDirection("متن [English](https://example.com)")).toBe("ltr");
    expect(detectLineDirection("abcdef **سلام**")).toBe("rtl");
    expect(detectLineDirection("**سلام** abcdef")).toBe("rtl");
    expect(detectDocumentDirection("English\nمتن", "rtl")).toBe("ltr");
    expect(detectDocumentDirection("English\nسلام", "ltr")).toBe("rtl");
  });

  it("returns null for neutral lines", () => {
    expect(detectLineDirection("|---|:-:|")).toBeNull();
    expect(detectLineDirection("---")).toBeNull();
    expect(detectLineDirection("۱۲۳ ، «»")).toBeNull();
    expect(detectLineDirection("")).toBeNull();
  });
});

describe("leading direction mark helpers", () => {
  it("inspects, strips, and applies RLM/LRM without duplication or conflict", () => {
    expect(leadingDirMark(`${RLM}سلام`)).toBe("rtl");
    expect(leadingDirMark(`${LRM}hello`)).toBe("ltr");
    expect(leadingDirMark(`\u061Cسلام`)).toBe("rtl");
    expect(leadingDirMark("سلام")).toBeNull();

    expect(stripLeadingDirMarks(`${RLM}${LRM}${RLM}متن`)).toBe("متن");
    expect(applyLeadingDirMark(`${LRM}${RLM}متن`, "rtl")).toBe(`${RLM}متن`);
    expect(applyLeadingDirMark(`${RLM}${RLM}متن`, "ltr")).toBe(`${LRM}متن`);
    expect(applyLeadingDirMark(`${RLM}${LRM}متن`, "auto")).toBe("متن");
  });

  it("manages marks cleanly after Markdown block prefixes", () => {
    const res1 = applyLineDirectionMark("- [x] سلام", "ltr");
    expect(res1).toEqual({ text: `- [x] ${LRM}سلام`, markStart: 6, oldMarkEnd: 6, newMarkEnd: 7 });

    const res2 = applyLineDirectionMark(`- [x] ${LRM}${RLM}سلام`, "rtl");
    expect(res2).toEqual({ text: `- [x] ${RLM}سلام`, markStart: 6, oldMarkEnd: 8, newMarkEnd: 7 });

    const res3 = applyLineDirectionMark(res2.text, "auto");
    expect(res3).toEqual({ text: "- [x] سلام", markStart: 6, oldMarkEnd: 7, newMarkEnd: 6 });
  });

  it("cycles tri-state overrides cleanly", () => {
    expect(nextDirectionOverride("auto", "rtl")).toBe("ltr");
    expect(nextDirectionOverride("ltr", "rtl")).toBe("rtl");
    expect(nextDirectionOverride("rtl", "rtl")).toBe("auto");

    expect(nextDirectionOverride("auto", "ltr")).toBe("rtl");
    expect(nextDirectionOverride("rtl", "ltr")).toBe("ltr");
    expect(nextDirectionOverride("ltr", "ltr")).toBe("auto");
  });

  it("counts strong prose characters without being skewed by stray dir marks", () => {
    const counts = countStrongDirections(`${RLM}abc اب`);
    expect(counts).toEqual({ rtl: 2, ltr: 3, first: "ltr" });
    expect(detectMajorityDirection({ rtl: 3, ltr: 1, first: "ltr" })).toBe("rtl");
    expect(detectMajorityDirection({ rtl: 1, ltr: 9, first: "rtl" })).toBe("ltr");
    expect(detectDirection(`  ${RLM}  `)).toBeNull();
  });

  it("ignores punctuation in both scripts when counting prose letters", () => {
    expect(countStrongDirections("abc اب؟؟؛")).toEqual({ rtl: 2, ltr: 3, first: "ltr" });
    expect(detectLineDirection("Hi سلام???!!")).toBe("rtl");
  });
});

describe("detectDocumentDirection", () => {
  it("counts letters rather than lines and skips markup and verbatim blocks", () => {
    const source = [
      "---", "title: English metadata", "---", "a", "b", "c", "متن فارسی",
      "```js", "const text = 'English code';", "```", "$$", "English math", "$$",
      "[متن](https://example.com/long-url) `English code` $english$",
    ].join("\r\n");
    expect(detectDocumentDirection(source, "ltr")).toBe("rtl");
    expect(detectDocumentDirection("۱۲۳!\n`code`", "rtl")).toBe("rtl");
    expect(detectDocumentDirection("Title\nسلام به همه", "ltr")).toBe("rtl");
  });
});

describe("detectSourceLineDirections", () => {
  it("keeps code, math and front matter LTR and inherits for neutral lines", () => {
    const src = [
      "---",
      "title: عنوان",
      "---",
      "# سلام",
      "",
      "```js",
      "// توضیح",
      "```",
      "| ستون | col |",
      "|---|---|",
      "",
      "$$",
      "x = ۱",
      "$$",
      "۱۲۳",
      "English",
      "> ```",
      "> متن کد",
      "> ```",
    ].join("\n");
    expect(detectSourceLineDirections(src, "rtl")).toEqual([
      "ltr",
      "ltr",
      "ltr",
      "rtl",
      "rtl",
      "ltr",
      "ltr",
      "ltr",
      "rtl",
      "rtl",
      "rtl",
      "ltr",
      "ltr",
      "ltr",
      "rtl",
      "ltr",
      "ltr",
      "ltr",
      "ltr",
    ]);
  });
});
