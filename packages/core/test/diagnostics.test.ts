import { describe, expect, it } from "vitest";
import { createPipeline, syntaxErrorDiagnostic, type Diagnostic } from "../src/index.js";
import { pipeline, registry } from "./helpers.js";

const codes = (ds: Diagnostic[]) => ds.map((d) => `${d.code}:${d.severity}`);
const slice = (src: string, d: Diagnostic) => src.slice(d.from, d.to);

describe("pipeline diagnostics", () => {
  it("rejects ESM unless allowed", () => {
    const src = "# a\n\nimport X from 'x'\n\nexport const y = 1\n";
    const r = pipeline.parse(src);
    expect(codes(r.diagnostics)).toEqual(["esm-disallowed:error", "esm-disallowed:error"]);
    expect(r.ok).toBe(false);
    expect(r.tree).not.toBeNull();
    expect(slice(src, r.diagnostics[0]!)).toBe("import X from 'x'");
    expect(r.diagnostics[0]).toMatchObject({ line: 3, column: 1 });
    expect(createPipeline({ registry, allowEsm: true }).parse(src).ok).toBe(true);
  });

  it("rejects expressions but allows MDX comments and literal attribute values", () => {
    const src = "a {1 + 1} b\n\n{/* comment */}\n\n<Callout type=\"info\" count={3} open={true} title={[\"a\"][0]}>x</Callout>\n";
    const r = pipeline.parse(src);
    expect(codes(r.diagnostics)).toEqual(["expression-disallowed:error", "expression-disallowed:error"]);
    expect(slice(src, r.diagnostics[0]!)).toBe("{1 + 1}");
    expect(slice(src, r.diagnostics[1]!)).toBe('title={["a"][0]}');
    const allowed = createPipeline({ registry, allowExpressions: true }).parse(src);
    expect(allowed.ok).toBe(true);
  });

  it("flags spread attributes as expressions", () => {
    const r = pipeline.parse("<Badge {...props}>x</Badge>\n");
    expect(codes(r.diagnostics)).toEqual(["expression-disallowed:error"]);
  });

  it("warns on raw HTML when disabled (JSX intrinsics and Markdown html)", () => {
    const strict = createPipeline({ registry, rawHtml: false });
    const src = "<div>x</div>\n\nمتن <span>y</span>\n";
    const r = strict.parse(src);
    expect(codes(r.diagnostics)).toEqual(["raw-html-disallowed:warning", "raw-html-disallowed:warning"]);
    expect(slice(src, r.diagnostics[1]!)).toBe("<span>");
    expect(r.ok).toBe(true);
    const md = createPipeline({ format: "md", rawHtml: false }).parse("<div>x</div>\n");
    expect(codes(md.diagnostics)).toEqual(["raw-html-disallowed:warning"]);
    expect(pipeline.parse(src).diagnostics).toEqual([]);
  });

  it("reports unknown components as warnings or errors", () => {
    const src = "<Nope a=\"1\">\n  x\n</Nope>\n\n<motion.div />\n";
    const r = pipeline.parse(src);
    expect(codes(r.diagnostics)).toEqual(["unknown-component:warning", "unknown-component:warning"]);
    expect(slice(src, r.diagnostics[0]!)).toBe('<Nope a="1">');
    expect(r.ok).toBe(true);
    const strict = createPipeline({ registry, unknownComponents: false }).parse(src);
    expect(codes(strict.diagnostics)).toEqual(["unknown-component:error", "unknown-component:error"]);
    expect(strict.ok).toBe(false);
    // Fragments are neither components nor HTML.
    expect(pipeline.parse("<>x</>\n").diagnostics).toEqual([]);
  });

  it("validates props against the registry", () => {
    const src = '<Callout type="bogus" count="3" open>x</Callout>\n\n<Video />\n';
    const r = pipeline.parse(src);
    expect(codes(r.diagnostics)).toEqual(["invalid-prop:warning", "invalid-prop:warning", "missing-prop:warning"]);
    expect(r.diagnostics[0]!.params).toMatchObject({ name: "Callout", prop: "type" });
    expect(slice(src, r.diagnostics[0]!)).toBe('type="bogus"');
    expect(r.diagnostics[2]!.params).toMatchObject({ name: "Video", prop: "src" });
    expect(r.ok).toBe(true);
  });

  it("flags unsafe URLs in links, images, definitions, JSX and HTML", () => {
    const src = [
      "[a](javascript:alert(1)) [b](JaVaScRiPt:x) [c](https://ok.com)",
      "",
      "![i](data:image/png;base64,AAAA) ![j](data:text/html,x) ![k](data:image/svg+xml,<svg/>)",
      "",
      "[d]: vbscript:msgbox",
      "",
      '<Video src="java\tscript:x" />',
      "",
      '<a href="data:text/html,<script>">x</a> <img src="data:image/svg+xml,x" />',
      "",
    ].join("\n");
    const r = pipeline.parse(src);
    const unsafe = r.diagnostics.filter((d) => d.code === "unsafe-url");
    expect(unsafe.map((d) => d.line)).toEqual([1, 1, 3, 5, 7, 9]);
    expect(unsafe.every((d) => d.severity === "error")).toBe(true);

    const md = createPipeline({ format: "md" }).parse('<a href="java&#115;cript:x">x</a>\n\n<img src="ok.png">\n');
    expect(codes(md.diagnostics)).toEqual(["unsafe-url:error"]);
  });

  it("reports syntax errors with accurate positions", () => {
    const cases: Array<[string, string]> = [
      ["# ok\n\n<X a=\n/>\n", "/"],
      ["para\n\n<a>\n\n</b>\n", "</b>"],
      ["x\n\n<Callout type=\"info\">\n\nunclosed\n", '<Callout type="info">'],
      ["export const a = ;\n", ";"],
    ];
    for (const [src, expected] of cases) {
      const r = pipeline.parse(src);
      expect(r.tree).toBeNull();
      expect(r.diagnostics).toHaveLength(1);
      const d = r.diagnostics[0]!;
      expect(d.code).toBe("mdx-syntax");
      expect(slice(src, d), src).toBe(expected);
    }
  });

  it("points acorn errors inside the expression", () => {
    const d = pipeline.parse("text {a b c} more\n").diagnostics[0]!;
    expect(d.code).toBe("mdx-syntax");
    expect(d.from).toBeGreaterThanOrEqual(5);
    expect(d.to).toBeLessThanOrEqual(12);
  });

  it("maps point and position shaped `place` values", () => {
    const src = "ab\ncd\n";
    expect(syntaxErrorDiagnostic({ reason: "x", place: { line: 2, column: 2 } }, src)).toMatchObject({ from: 4, to: 5, line: 2, column: 2 });
    expect(syntaxErrorDiagnostic({ reason: "x", place: { start: { offset: 3 }, end: { offset: 5 } } }, src)).toMatchObject({ from: 3, to: 5, line: 2, column: 1 });
    expect(syntaxErrorDiagnostic({ reason: "x" }, src)).toMatchObject({ from: 0, to: 1 });
    expect(syntaxErrorDiagnostic({ reason: "x", place: { offset: 6 } }, src)).toMatchObject({ from: 5, to: 6 });
  });

  it("warns on malformed front matter", () => {
    const src = '---\ntitle: "عنوان\ntags: [a]\n\tbad: 1\njust text\ntitle: again\n---\n\n# x\n';
    const r = pipeline.parse(src);
    expect(r.diagnostics.map((d) => [d.code, d.line])).toEqual([
      ["frontmatter-syntax", 2],
      ["frontmatter-syntax", 4],
      ["frontmatter-syntax", 5],
      ["frontmatter-syntax", 6],
    ]);
    expect(r.ok).toBe(true);
    expect(pipeline.parse("---\ntitle: x\nlist:\n  - a\n  - b: c\ntext: |\n  any: thing\n  \"x\n---\n").diagnostics).toEqual([]);
  });

  it("ok reflects only error severity", () => {
    expect(pipeline.parse("<Unknown />\n").ok).toBe(true);
    expect(pipeline.validate("{x}\n").map((d) => d.code)).toEqual(["expression-disallowed"]);
  });
});

describe("GFM feature toggles", () => {
  it("disables sub-features by construct", () => {
    const p = createPipeline({ tables: false, taskLists: false, strikethrough: false, autolinks: false });
    const tree = p.parse("| a |\n| - |\n\n- [ ] x\n\n~~s~~ https://x.com\n").tree!;
    const types = tree.children.map((c) => c.type);
    expect(types).toEqual(["paragraph", "list", "paragraph"]);
    expect((tree.children[1] as any).children[0].checked).toBeNull();
    expect((tree.children[2] as any).children.map((c: any) => c.type)).toEqual(["text"]);
  });
});
