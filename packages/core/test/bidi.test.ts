import { describe, expect, it } from "vitest";
import {
  blockPrefixLength,
  detectDirection,
  detectLineDirection,
  detectSourceLineDirections,
  findLtrIslands,
  hasRtl,
  resolveDirection,
  stripBlockPrefix,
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
    ["**سلام** world", "rtl"],
    ["**Hello** دنیا", "ltr"],
    ["[لینک](https://x.com) متن", "rtl"],
    ["[link](https://x.com) متن", "ltr"],
    ["![image](x.png) متن فارسی", "rtl"],
    ["![تصویر](x.png) English text", "ltr"],
    ["`npm i` را اجرا کنید", "rtl"],
    ['<Tag prop="x"> سلام', "rtl"],
    ['<Note title="سلام">', "ltr"],
    ["۱. اول", "rtl"],
    ["1. اول", "rtl"],
    ["| ستون | col |", "rtl"],
    ["| col | ستون |", "ltr"],
    ["$x$ برابر است با", "rtl"],
    ["https://fa.wikipedia.org/wiki/ایران متن", "rtl"],
    ["https://fa.wikipedia.org/wiki/ایران", "ltr"],
    ["🎉 جشن", "rtl"],
    ["«سلام» گفت", "rtl"],
    ["> [!note] عنوان", "rtl"],
    ["> [!note] Title", "ltr"],
    ["- [x] کار", "rtl"],
    ["{/* note */} متن", "rtl"],
  ])("%s → %s", (line, dir) => {
    expect(detectLineDirection(line)).toBe(dir);
  });

  it("returns null for neutral lines", () => {
    expect(detectLineDirection("|---|:-:|")).toBeNull();
    expect(detectLineDirection("---")).toBeNull();
    expect(detectLineDirection("۱۲۳ ، «»")).toBeNull();
    expect(detectLineDirection("")).toBeNull();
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
