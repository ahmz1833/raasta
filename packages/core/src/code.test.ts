import { describe, expect, it } from "vitest";
import { FENCE_LANGUAGES, fenceLanguage, highlightFence } from "./code.js";

describe("fenced code without a browser", () => {
  it("resolves the language picker and common aliases from the same registry", () => {
    for (const lang of FENCE_LANGUAGES.filter((id) => id !== "text")) expect(fenceLanguage(lang), lang).not.toBeNull();
    expect(fenceLanguage("PY {1,2}")).toBe(fenceLanguage("python"));
    expect(fenceLanguage("shell")).toBe(fenceLanguage("bash"));
    expect(fenceLanguage("constructor")).toBeNull();
  });

  it("distinguishes comments, regular expressions and calls without changing offsets", () => {
    const sample = (lang: string, code: string, token: string) => {
      const parts: string[] = [];
      highlightFence(lang, code, (from, to, classes) => {
        if (classes.split(" ").includes(token)) parts.push(code.slice(from, to));
      });
      return parts;
    };
    expect(sample("jsonc", '{ /* first\nsecond */ "a": null }', "tok-comment")).toEqual(["/* first\nsecond */"]);
    expect(sample("js", "/foo/i.test(input)", "tok-regexp")).toEqual(["/foo/i"]);
    expect(sample("py", "print(1)", "tok-function")).toEqual(["print"]);
    expect(sample("unknown", "print(1)", "tok-function")).toEqual([]);
  });

  it.each([
    ["md", "```js\nconst nested = 1;\n```", "const"],
    ["kt", "fun square(x: Int) = x * x", "fun"],
    ["swift", "let value = 1", "let"],
    ["dockerfile", "FROM node:24", "FROM"],
    ["ps1", "if ($true) { Write-Host 'ok' }", "if"],
    ["html", "<script>const count = 2;</script>", "const"],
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
