import { describe, expect, it } from "vitest";
import { en } from "./en.js";
import { fa } from "./fa.js";

describe("i18n catalogs", () => {
  it("fa has exactly the keys of en", () => {
    expect(Object.keys(fa).sort()).toEqual(Object.keys(en).sort());
  });
  it("placeholders match across locales", () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(vars(fa[k]), k).toEqual(vars(en[k]));
  });
});
