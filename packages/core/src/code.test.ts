import { describe, expect, it } from "vitest";
import { FENCE_LANGUAGES, fenceLanguage, highlightFence } from "./code.js";

describe("fenced code without a browser", () => {
  it("resolves the language picker and common aliases from the same registry", () => {
    for (const lang of FENCE_LANGUAGES.filter((id) => id !== "text")) expect(fenceLanguage(lang), lang).not.toBeNull();
    expect(fenceLanguage("PY {1,2}")).toBe(fenceLanguage("python"));
    expect(fenceLanguage("shell")).toBe(fenceLanguage("bash"));
    expect(fenceLanguage("constructor")).toBeNull();
  });

  it.each([
    ["py", "def square(x):\n    return x * x", "def"],
    ["sh", 'for i in 1 2; do echo "$i"; done', "for"],
    ["TS", "const value: string = 'x'", "const"],
    ["sql", "SELECT id FROM items", "SELECT"],
  ])("highlights %s with offsets into the original source", (info, text, keyword) => {
    const keywords: string[] = [];
    highlightFence(info, text, (from, to, classes) => {
      if (classes.includes("tok-keyword")) keywords.push(text.slice(from, to));
    });
    expect(keywords).toContain(keyword);
  });
});
