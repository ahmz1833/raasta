import { describe, expect, it } from "vitest";
import { componentSnippet, openTagAt, unclosedTag } from "../src/autocomplete.js";
import { codeLanguageFor, scanExpression, scanJsxTag } from "../src/language.js";
import { inVerbatimContext } from "../src/syntax.js";
import { components, fullTree, mkState } from "./helpers.js";

function names(doc: string, features = {}) {
  const s = mkState(doc, features);
  const out = new Set<string>();
  fullTree(s).iterate({ enter: (n) => void out.add(n.name) });
  return out;
}

describe("JSX scanning", () => {
  it("scans tags with string, expression and spread attributes across lines", () => {
    const tag = scanJsxTag('<Card title="a > b" n={{ x: "}" }}\n  {...rest} open />rest', 0)!;
    expect(tag).toMatchObject({ name: "Card", selfClosing: true, closing: false, attrs: ["title", "n", "open"] });
    expect(tag.end).toBe('<Card title="a > b" n={{ x: "}" }}\n  {...rest} open />'.length);
    expect(scanJsxTag("</Card>", 0)).toMatchObject({ closing: true, name: "Card" });
    expect(scanJsxTag("<>", 0)).toMatchObject({ name: "", end: 2 });
  });
  it("rejects autolinks, comments and broken tags", () => {
    expect(scanJsxTag("<https://x.com>", 0)).toBeNull();
    expect(scanJsxTag("<!-- c -->", 0)).toBeNull();
    expect(scanJsxTag('<A b="x', 0)).toBeNull();
    expect(scanJsxTag("< A>", 0)).toBeNull();
  });
  it("balances expressions with strings", () => {
    expect(scanExpression("{a('}')}x", 0)).toBe(8);
    expect(scanExpression("{a", 0)).toBe(-1);
  });
});

describe("markdown grammar", () => {
  it("parses MDX constructs", () => {
    const n = names('---\na: 1\n---\n\nimport X from "x"\n\n<A b="c">\n\nمتن $x$ {y}\n\n</A>\n\n$$\nx\n$$\n');
    for (const name of ["FrontMatter", "Esm", "JsxFlow", "JsxTag", "InlineMath", "JsxExpression", "MathBlock"]) {
      expect(n.has(name), name).toBe(true);
    }
  });
  it("treats plain markdown HTML as HTML, not JSX", () => {
    const n = names("<div>\nhi\n</div>\n\ntext <b>x</b>\n", { customJsx: false });
    expect(n.has("HTMLBlock")).toBe(true);
    expect(n.has("JsxTag")).toBe(false);
  });
  it("disables indented code in MDX only", () => {
    expect(names("    indented\n").has("CodeBlock")).toBe(false);
    expect(names("    indented\n", { customJsx: false }).has("CodeBlock")).toBe(true);
  });
  it("does not take an unterminated --- for front matter", () => {
    expect(names("---\nسلام\n").has("FrontMatter")).toBe(false);
  });
  it("maps fence info strings to bundled languages", () => {
    expect(codeLanguageFor("tsx")?.name).toBeTruthy();
    expect(codeLanguageFor("html")).not.toBeNull();
    expect(codeLanguageFor("python")?.name).toBe("python");
    expect(codeLanguageFor("sh")).toBe(codeLanguageFor("bash"));
    expect(codeLanguageFor("text")).toBeNull();
    expect(codeLanguageFor("unknown")).toBeNull();
  });
});

describe("verbatim context", () => {
  const doc = '---\nk: v\n---\n\nمتن `کد` و $x$ <A b="c" /> [l](http://u)\n\n```\ncode\n```\n';
  const s = mkState(doc);
  const at = (needle: string, delta = 1) => inVerbatimContext(s, doc.indexOf(needle) + delta);
  it("is true inside code, math, tags, URLs and front matter", () => {
    expect(at("کد")).toBe(true);
    expect(at("x$")).toBe(true);
    expect(at('b="c"')).toBe(true);
    expect(at("http", 2)).toBe(true);
    expect(at("k: v")).toBe(true);
    expect(at("code")).toBe(true);
  });
  it("is false in prose and right after a code span", () => {
    expect(at("متن")).toBe(false);
    expect(at(" و", 0)).toBe(false);
  });
});

describe("completion helpers", () => {
  it("finds the innermost unclosed element", () => {
    expect(unclosedTag("<A>\n<B x={1}>\n<C />\n</B>\n")).toBe("A");
    expect(unclosedTag("<A><B>")).toBe("B");
    expect(unclosedTag("<A></A>")).toBeNull();
  });
  it("locates attribute and value positions inside an open tag", () => {
    expect(openTagAt('<Callout type="in', 17)).toMatchObject({ name: "Callout", valueOf: "type", wordFrom: 15 });
    expect(openTagAt('<Callout type="info" ti', 23)).toMatchObject({ name: "Callout", attrs: ["type"], valueOf: null, wordFrom: 21 });
    expect(openTagAt("<Callout>te", 11)).toBeNull();
  });
  it("builds snippets with required props", () => {
    expect(componentSnippet(components[0]!)).toBe('Callout type="${info}">\n${}\n</Callout>');
    expect(componentSnippet(components[2]!)).toBe('Video src="${src}" />');
  });
});
