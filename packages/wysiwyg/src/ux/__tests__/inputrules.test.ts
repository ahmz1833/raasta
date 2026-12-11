import { afterEach, describe, expect, it } from "vitest";
import { doc, makeView, p, type TestView } from "./harness.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});

function fresh(options = {}) {
  tv = makeView(doc(p()), { cursor: 1, options });
  return tv;
}
const first = (v: TestView) => v.view.state.doc.firstChild!;

describe("block input rules", () => {
  it("turns `# ` into a heading and Backspace reverts to text", () => {
    const v = fresh();
    v.type("# ");
    expect(first(v).type.name).toBe("heading");
    expect(first(v).attrs.level).toBe(1);
    expect(v.press("Backspace")).toBe(true);
    expect(first(v).type.name).toBe("paragraph");
    expect(v.text()).toBe("# ");
  });

  it("supports levels up to six and Persian text after", () => {
    const v = fresh();
    v.type("### سلام");
    expect(first(v).attrs.level).toBe(3);
    expect(first(v).textContent).toBe("سلام");
  });

  it("wraps quotes and converts `[!kind]` inside a quote to a callout", () => {
    const v = fresh();
    v.type("> ");
    expect(first(v).type.name).toBe("blockquote");
    v.type("[!warning] ");
    expect(first(v).type.name).toBe("callout");
    expect(first(v).attrs.kind).toBe("warning");
  });

  it("does not create callouts when the feature is off", () => {
    const v = fresh({ features: { callouts: false } });
    v.type("> [!note] ");
    expect(first(v).type.name).toBe("blockquote");
  });

  it("creates bullet, ordered (Latin and Persian digits) and task lists", () => {
    let v = fresh();
    v.type("- a");
    expect(first(v).type.name).toBe("bullet_list");
    v.destroy();

    v = fresh();
    v.type("3) x");
    expect(first(v).type.name).toBe("ordered_list");
    expect(first(v).attrs.order).toBe(3);
    expect(first(v).attrs.delimiter).toBe(")");
    v.destroy();

    v = fresh();
    v.type("۱. مورد");
    expect(first(v).type.name).toBe("ordered_list");
    expect(first(v).attrs.order).toBe(1);
    v.destroy();

    v = fresh();
    v.type("- [ ] کار");
    expect(first(v).type.name).toBe("bullet_list");
    expect(first(v).firstChild!.attrs.checked).toBe(false);
    expect(v.text()).toBe("کار");
    v.destroy();

    v = fresh();
    v.type("[x] done");
    expect(first(v).firstChild!.attrs.checked).toBe(true);
    tv = v;
  });

  it("converts --- on type into a rule and Backspace restores it", () => {
    const v = fresh();
    v.type("---");
    expect(first(v).type.name).toBe("horizontal_rule");
    expect(v.press("Backspace")).toBe(true);
    expect(v.text()).toBe("---");
  });

  it("converts fences, $$, *** and pipe rows on Enter (revertible)", () => {
    let v = fresh();
    v.type("```js");
    v.press("Enter");
    expect(first(v).type.name).toBe("code_block");
    expect(first(v).attrs.lang).toBe("js");
    v.press("Backspace");
    expect(first(v).type.name).toBe("paragraph");
    expect(v.text()).toBe("```js");
    v.destroy();

    v = fresh();
    v.type("$$");
    v.press("Enter");
    expect(first(v).type.name).toBe("math_block");
    v.destroy();

    v = fresh();
    v.type("***");
    v.press("Enter");
    expect(first(v).type.name).toBe("horizontal_rule");
    v.destroy();

    v = fresh();
    v.type("| نام | name |");
    v.press("Enter");
    const t = first(v);
    expect(t.type.name).toBe("table");
    expect(t.childCount).toBe(2);
    expect(t.firstChild!.firstChild!.type.name).toBe("table_header");
    expect(t.firstChild!.firstChild!.textContent).toBe("نام");
    expect(v.view.state.selection.$from.parent.type.name).toBe("table_cell");
    tv = v;
  });

  it("does nothing when input rules are disabled", () => {
    const v = fresh({ features: { inputRules: false } });
    v.type("# **x**");
    expect(first(v).type.name).toBe("paragraph");
    expect(v.text()).toBe("# **x**");
  });

  it("honours live option changes", () => {
    const v = fresh();
    v.h.setOptions({ features: { inputRules: false } });
    v.type("# ");
    expect(first(v).type.name).toBe("paragraph");
  });
});

describe("inline input rules", () => {
  const marksOf = (v: TestView, text: string) => {
    let names: string[] | null = null;
    v.view.state.doc.descendants((node) => {
      if (node.isText && node.text === text) names = node.marks.map((m) => m.type.name);
    });
    return names;
  };

  it("bold with ** and Backspace revert", () => {
    const v = fresh();
    v.type("a **پررنگ**");
    expect(v.text()).toBe("a پررنگ");
    expect(marksOf(v, "پررنگ")).toEqual(["strong"]);
    v.press("Backspace");
    expect(v.text()).toBe("a **پررنگ**");
  });

  it("emphasis with * and _ but not inside words", () => {
    let v = fresh();
    v.type("*کج* ");
    expect(marksOf(v, "کج")).toEqual(["em"]);
    v.destroy();

    v = fresh();
    v.type("snake_case_name");
    expect(v.text()).toBe("snake_case_name");
    v.destroy();

    // ZWNJ joins Persian word parts: `_` next to it is intraword.
    v = fresh();
    v.type("کتاب‌_ها_");
    expect(v.text()).toBe("کتاب‌_ها_");
    v.destroy();

    v = fresh();
    v.type("_x_ ");
    expect(marksOf(v, "x")).toEqual(["em"]);
    tv = v;
  });

  it("strike and inline code (code with smart pairs leaves no stray backtick)", () => {
    let v = fresh();
    v.type("~~old~~");
    expect(marksOf(v, "old")).toEqual(["strike"]);
    v.destroy();

    v = fresh();
    v.type("run `npm i` now");
    expect(v.text()).toBe("run npm i now");
    expect(marksOf(v, "npm i")).toEqual(["code"]);
    tv = v;
  });

  it("inline math but not prices", () => {
    let v = fresh();
    v.type("فرمول $x^2$ ");
    const math = v.view.state.doc.firstChild!.child(1);
    expect(math.type.name).toBe("math_inline");
    expect(math.attrs.tex).toBe("x^2");
    v.destroy();

    v = fresh();
    v.type("costs $5 and $6 total");
    expect(v.text()).toBe("costs $5 and $6 total");
    tv = v;
  });

  it("links with safe URLs only", () => {
    let v = fresh();
    v.type("[سایت](https://example.com)");
    expect(v.text()).toBe("سایت");
    const mark = v.view.state.doc.firstChild!.firstChild!.marks[0]!;
    expect(mark.type.name).toBe("link");
    expect(mark.attrs.href).toBe("https://example.com");
    v.destroy();

    v = fresh();
    v.type("[x](javascript:alert)");
    expect(v.view.state.doc.firstChild!.firstChild!.marks).toHaveLength(0);
    tv = v;
  });

  it("images", () => {
    const v = fresh();
    v.type("![alt](/a.png)");
    const img = v.view.state.doc.firstChild!.firstChild!;
    expect(img.type.name).toBe("image");
    expect(img.attrs.src).toBe("/a.png");
    expect(img.attrs.alt).toBe("alt");
  });
});
