import { describe, expect, it } from "vitest";
import { createFindMatcher, stepFindMatch } from "../src/index.js";
import type { FindQuery } from "../src/index.js";

const query = (text: string, opts: Partial<FindQuery> = {}): FindQuery => ({
  text,
  replace: "",
  matchCase: false,
  wholeWord: false,
  regexp: false,
  ...opts,
});
const found = (text: string, q: FindQuery) => createFindMatcher(q)!(text).map((m) => text.slice(m.from, m.to));
const replaced = (text: string, q: FindQuery) =>
  createFindMatcher(q)!(text).reduceRight((s, m) => s.slice(0, m.from) + m.insert + s.slice(m.to), text);

describe("find", () => {
  it("treats a plain query as literal text", () => {
    expect(found("a.b a+b axb \\d", query("a.b"))).toEqual(["a.b"]);
    expect(found("a.b a+b axb \\d", query("\\d"))).toEqual(["\\d"]);
    expect(replaced("cost", query("cost", { replace: "$1 $&" }))).toBe("$1 $&");
  });

  it("matches Persian and Arabic letter forms unless the case must match", () => {
    expect(found("علي علی كتاب کتاب", query("علی"))).toEqual(["علي", "علی"]);
    expect(found("علي علی كتاب کتاب", query("كتاب"))).toEqual(["كتاب", "کتاب"]);
    expect(found("علي علی", query("علی", { matchCase: true }))).toEqual(["علی"]);
  });

  it("knows Persian words, where a half-space does not end a word", () => {
    const whole = { wholeWord: true };
    expect(found("کتاب کتاب‌ها کتابخانه «کتاب»", query("کتاب", whole))).toHaveLength(2);
    expect(found("f(x) af(x)", query("f(", whole))).toEqual(["f("]);
  });

  it("supports patterns, groups and escapes", () => {
    const re = { regexp: true };
    expect(replaced("2024-08", query("(\\d+)-(\\d+)", { ...re, replace: "$2/$1$$\\n$&$3" }))).toBe(
      "08/2024$\n2024-08$3",
    );
    expect(found("a\nb", query("^.$", re))).toEqual(["a", "b"]);
    expect(found("a-b", query("a\\-b", re))).toEqual(["a-b"]);
    expect(createFindMatcher(query("(", re))).toBeNull();
  });

  it("does not loop on empty matches", () => {
    expect(found("😀😀 x", query("x*", { regexp: true }))).toEqual(["x"]);
    expect(found("abc", query(""))).toEqual([]);
  });

  it("steps from the selection and wraps around", () => {
    const m = createFindMatcher(query("a"))!("a a a");
    const step = (from: number, to: number, dir: -1 | 0 | 1) => stepFindMatch(m, { from, to }, dir)?.from;
    expect([step(0, 1, 1), step(4, 5, 1), step(0, 1, -1), step(1, 1, 1), step(2, 3, 0), step(5, 5, 0)]).toEqual([
      2, 0, 4, 2, 2, 0,
    ]);
    expect(stepFindMatch([], { from: 0, to: 0 }, 1)).toBeUndefined();
  });
});
