import type {
  MdxJsxAttribute,
  MdxJsxAttributeValueExpression,
  MdxJsxExpressionAttribute,
  MdxJsxFlowElement,
  MdxJsxTextElement,
} from "mdast-util-mdx-jsx";
import { makeDiagnostic } from "./diagnostic.js";
import { estreeFromLiteral, formatLiteral, literalFromEstree, parseLiteral, type LiteralResult } from "./literal.js";
import type { Diagnostic, MdxComponentSpec, PropSpec, PropValue } from "./types.js";

export interface JsxPropsResult {
  props: Record<string, PropValue>;
  diagnostics: Diagnostic[];
  /** True when every attribute is a literal, so `writeJsxAttributes(props)` regenerates it faithfully. */
  literal: boolean;
}

export interface ReadJsxPropsOptions {
  /** When true, non-literal expressions are kept silently (still `literal: false`). Default false. */
  allowExpressions?: boolean;
}

/** Evaluate one attribute value expression as a literal (never executes code). */
export function readAttributeExpression(value: MdxJsxAttributeValueExpression): LiteralResult {
  const estree = value.data?.estree;
  if (estree) return literalFromEstree(estree);
  return parseLiteral(value.value);
}

function propValueMatches(spec: PropSpec, value: PropValue): boolean {
  switch (spec.type) {
    case "string":
    case "url":
      return typeof value === "string";
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "enum":
      return typeof value === "string" && (!spec.options || spec.options.includes(value));
    case "json":
      return true;
  }
}

/**
 * Read JSX attributes as JSON-safe literals. String attributes and bare
 * attributes (`true`) are read directly; `{…}` values are evaluated only when
 * they are literals (numbers, booleans, null, strings, arrays, objects).
 * With a spec, values are checked against its `PropSpec`s.
 */
export function readJsxProps(
  node: MdxJsxFlowElement | MdxJsxTextElement,
  spec?: MdxComponentSpec,
  options: ReadJsxPropsOptions = {},
): JsxPropsResult {
  const props: Record<string, PropValue> = {};
  const diagnostics: Diagnostic[] = [];
  const name = node.name ?? "";
  let literal = true;

  const nonLiteral = (attr: MdxJsxAttribute | MdxJsxExpressionAttribute) => {
    literal = false;
    if (!options.allowExpressions) {
      diagnostics.push(makeDiagnostic(attr.position ?? node.position, "error", "expression-disallowed", { name }));
    }
  };

  for (const attr of node.attributes) {
    if (attr.type !== "mdxJsxAttribute") {
      nonLiteral(attr);
      continue;
    }
    let value: PropValue;
    if (attr.value == null) value = true;
    else if (typeof attr.value === "string") value = attr.value;
    else {
      const r = readAttributeExpression(attr.value);
      if (!r.ok) {
        nonLiteral(attr);
        continue;
      }
      value = r.value;
    }
    Object.defineProperty(props, attr.name, { value, enumerable: true, writable: true, configurable: true });

    const propSpec = spec?.props && Object.hasOwn(spec.props, attr.name) ? spec.props[attr.name] : undefined;
    if (propSpec && !propValueMatches(propSpec, value)) {
      diagnostics.push(
        makeDiagnostic(attr.position ?? node.position, "warning", "invalid-prop", {
          name,
          prop: attr.name,
          expected: propSpec.type === "enum" && propSpec.options ? propSpec.options.join(" | ") : propSpec.type,
        }),
      );
    }
  }

  if (spec?.props) {
    const present = new Set(
      node.attributes.flatMap((a) => (a.type === "mdxJsxAttribute" ? [a.name] : [])),
    );
    // A spread (`{...x}`) may supply anything, so required checks would be guesses.
    const hasSpread = node.attributes.some((a) => a.type === "mdxJsxExpressionAttribute");
    if (!hasSpread) {
      for (const [prop, ps] of Object.entries(spec.props)) {
        if (ps.required && !present.has(prop)) {
          diagnostics.push(makeDiagnostic(openingTagPosition(node), "warning", "missing-prop", { name, prop }));
        }
      }
    }
  }

  return { props, diagnostics, literal };
}

/** Approximate the opening tag: the element start up to its first attribute end, else the whole element. */
function openingTagPosition(node: MdxJsxFlowElement | MdxJsxTextElement) {
  const pos = node.position;
  const last = node.attributes[node.attributes.length - 1]?.position;
  if (!pos || !last) return pos;
  return { start: pos.start, end: last.end };
}

/**
 * Turn literal props into mdast JSX attributes.
 *
 * Strings become `name="…"`, `true` a bare `name`, everything else a literal
 * expression `name={…}` (with a matching `data.estree`).
 *
 * Order: names listed in `order` first (pass the original attribute order to
 * keep round-trips stable), then the spec's declared prop order, then the
 * remaining names alphabetically, so freshly created elements are deterministic.
 */
export function writeJsxAttributes(
  props: Record<string, PropValue>,
  spec?: MdxComponentSpec,
  order?: readonly string[],
): MdxJsxAttribute[] {
  const names = Object.keys(props);
  const rank = new Map<string, number>();
  let i = 0;
  for (const n of order ?? []) if (!rank.has(n)) rank.set(n, i++);
  for (const n of Object.keys(spec?.props ?? {})) if (!rank.has(n)) rank.set(n, i++);
  names.sort((a, b) => {
    const ra = rank.get(a);
    const rb = rank.get(b);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  return names.map((name): MdxJsxAttribute => {
    const value = props[name]!;
    if (value === true) return { type: "mdxJsxAttribute", name, value: null };
    if (typeof value === "string") return { type: "mdxJsxAttribute", name, value };
    return {
      type: "mdxJsxAttribute",
      name,
      value: {
        type: "mdxJsxAttributeValueExpression",
        value: formatLiteral(value),
        data: { estree: estreeFromLiteral(value) as never },
      },
    };
  });
}

/** Attribute names in source order (the `order` hint for `writeJsxAttributes`). */
export function jsxAttributeOrder(node: MdxJsxFlowElement | MdxJsxTextElement): string[] {
  return node.attributes.flatMap((a) => (a.type === "mdxJsxAttribute" ? [a.name] : []));
}
