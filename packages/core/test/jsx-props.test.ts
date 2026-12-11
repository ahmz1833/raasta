import type { MdxJsxFlowElement } from "mdast-util-mdx-jsx";
import { describe, expect, it } from "vitest";
import {
  formatLiteral,
  jsxAttributeOrder,
  parseLiteral,
  readJsxProps,
  writeJsxAttributes,
  type MdxComponentSpec,
} from "../src/index.js";
import { pipeline, registry, roundTrip } from "./helpers.js";

function firstElement(src: string): MdxJsxFlowElement {
  const node = pipeline.parse(src).tree!.children[0]!;
  if (node.type !== "mdxJsxFlowElement") throw new Error(`expected element, got ${node.type}`);
  return node;
}

describe("parseLiteral (no eval)", () => {
  it.each([
    ["3", 3],
    ["-2.5e3", -2500],
    ["0x1F", 31],
    ["true", true],
    ["null", null],
    ['"سلام"', "سلام"],
    ["'it\\'s'", "it's"],
    ["`tpl`", "tpl"],
    ['["a", 1, [true],]', ["a", 1, [true]]],
    ["{ a: 1, 'b-c': [null], \"d\": { e: 'f', }, }", { a: 1, "b-c": [null], d: { e: "f" } }],
    ["/* c */ 1 // trailing", 1],
    ['"\\u0633\\n"', "س\n"],
  ])("%s", (src, expected) => {
    expect(parseLiteral(src)).toEqual({ ok: true, value: expected });
  });

  it.each(["a", "a + 1", "f()", "`x${y}`", "[1, x]", "{ [k]: 1 }", "{ a }", "1 2", "undefined", "NaN", "'unterminated", "{a: () => 1}"])(
    "rejects %s",
    (src) => {
      expect(parseLiteral(src).ok).toBe(false);
    },
  );

  it("does not pollute prototypes", () => {
    const r = parseLiteral('{"__proto__": {"polluted": true}}');
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf((r as { value: object }).value)).toBe(Object.prototype);
  });
});

describe("readJsxProps", () => {
  it("evaluates literal attribute expressions via estree", () => {
    const el = firstElement(
      "<Callout type=\"info\" count={3} neg={-1} open data={{ a: [1, 'x'], b: null }} t={`x`} off={false} />\n",
    );
    const r = readJsxProps(el, registry.get("Callout"));
    expect(r.literal).toBe(true);
    expect(r.diagnostics).toEqual([]);
    expect(r.props).toEqual({ type: "info", count: 3, neg: -1, open: true, data: { a: [1, "x"], b: null }, t: "x", off: false });
  });

  it("falls back to the literal parser when there is no estree", () => {
    const el = firstElement("<Badge n={[1, 2]} />\n");
    const attr = el.attributes[0] as any;
    delete attr.value.data;
    expect(readJsxProps(el).props).toEqual({ n: [1, 2] });
  });

  it("marks non-literals and reports them unless expressions are allowed", () => {
    const el = firstElement("<Badge a={x} b={f()} {...rest} c=\"ok\" />\n");
    const r = readJsxProps(el);
    expect(r.literal).toBe(false);
    expect(r.props).toEqual({ c: "ok" });
    expect(r.diagnostics.map((d) => d.code)).toEqual(["expression-disallowed", "expression-disallowed", "expression-disallowed"]);
    expect(r.diagnostics[0]).toMatchObject({ line: 1, column: 8, from: 7, to: 12 });
    const allowed = readJsxProps(el, undefined, { allowExpressions: true });
    expect(allowed.literal).toBe(false);
    expect(allowed.diagnostics).toEqual([]);
  });

  it("type-checks against PropSpecs", () => {
    const spec: MdxComponentSpec = {
      name: "X",
      kind: "flow",
      hasChildren: false,
      props: {
        s: { type: "string" },
        n: { type: "number" },
        b: { type: "boolean" },
        e: { type: "enum", options: ["a", "b"] },
        u: { type: "url" },
        j: { type: "json" },
        req: { type: "string", required: true },
      },
    };
    const el = firstElement('<X s={1} n="1" b="true" e="c" u={2} j={{ any: [1] }} />\n');
    const r = readJsxProps(el, spec);
    expect(r.diagnostics.map((d) => `${d.code}:${d.params?.prop}`)).toEqual([
      "invalid-prop:s",
      "invalid-prop:n",
      "invalid-prop:b",
      "invalid-prop:e",
      "invalid-prop:u",
      "missing-prop:req",
    ]);
    expect(r.diagnostics.every((d) => d.severity === "warning")).toBe(true);
  });
});

describe("writeJsxAttributes", () => {
  const spec = registry.get("Callout")!;

  it("emits idiomatic attributes", () => {
    const attrs = writeJsxAttributes({ title: "عنوان", open: true, count: 3, off: false, data: { a: [1, "x"], "b-c": null } }, spec);
    expect(attrs.map((a) => a.name)).toEqual(["title", "count", "open", "data", "off"]);
    const tree = {
      type: "root" as const,
      children: [{ type: "mdxJsxFlowElement" as const, name: "Callout", attributes: attrs, children: [] }],
    };
    expect(pipeline.serialize(tree)).toBe('<Callout title="عنوان" count={3} open data={{ a: [1, "x"], "b-c": null }} off={false} />\n');
  });

  it("round-trips through readJsxProps", () => {
    const props = { type: "warning", count: -2, open: true, data: { k: ["v", 1.5, null, false] } };
    const el = { type: "mdxJsxFlowElement" as const, name: "Callout", attributes: writeJsxAttributes(props, spec), children: [] };
    expect(readJsxProps(el, spec).props).toEqual(props);
    const reparsed = firstElement(pipeline.serialize({ type: "root", children: [el] }));
    expect(readJsxProps(reparsed, spec)).toMatchObject({ props, literal: true, diagnostics: [] });
  });

  it("honours an order hint so edits keep the original attribute order", () => {
    const src = '<Callout open count={1} type="info" zeta="z" alpha="a" />\n';
    const el = firstElement(src);
    const { props } = readJsxProps(el, spec);
    const rewritten = writeJsxAttributes(props, spec, jsxAttributeOrder(el));
    expect(pipeline.serialize({ type: "root", children: [{ ...el, attributes: rewritten }] })).toBe(src);
    // Without a hint: spec order, then the rest alphabetically.
    expect(writeJsxAttributes(props, spec).map((a) => a.name)).toEqual(["type", "count", "open", "alpha", "zeta"]);
  });

  it("formats literals like hand-written JSX", () => {
    expect(formatLiteral({ a: 1, "x y": [true, null, "s"] })).toBe('{ a: 1, "x y": [true, null, "s"] }');
    expect(formatLiteral([])).toBe("[]");
    expect(formatLiteral({})).toBe("{}");
  });

  it("keeps literal-only components byte-identical", () => {
    const src = '<Callout type="info" count={3} open data={{ a: [1, "x"] }}>\n  متن\n</Callout>\n';
    expect(roundTrip(src)).toBe(src);
  });
});
