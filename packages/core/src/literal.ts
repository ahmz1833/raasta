import type { PropValue } from "./types.js";

/**
 * Literal evaluation of attribute expressions without executing code.
 * Two front ends share one result type: an ESTree walker (when micromark
 * attached `data.estree`) and a tiny JSON5-ish parser for nodes built by hand.
 */
export type LiteralResult = { ok: true; value: PropValue } | { ok: false };

const FAIL: LiteralResult = { ok: false };

interface EsNode {
  type: string;
  [key: string]: unknown;
}

/** Evaluate an ESTree `Program` holding one expression statement. */
export function literalFromEstree(program: unknown): LiteralResult {
  const p = program as EsNode | undefined;
  if (!p || p.type !== "Program") return FAIL;
  const body = p.body as EsNode[] | undefined;
  if (!body || body.length !== 1 || body[0]!.type !== "ExpressionStatement") return FAIL;
  return evalNode(body[0]!.expression as EsNode, 0);
}

function evalNode(node: EsNode | null | undefined, depth: number): LiteralResult {
  if (!node || depth > 64) return FAIL;
  switch (node.type) {
    case "Literal": {
      if ("regex" in node || "bigint" in node) return FAIL;
      const v = node.value;
      if (v === null || typeof v === "string" || typeof v === "boolean") return { ok: true, value: v };
      if (typeof v === "number" && Number.isFinite(v)) return { ok: true, value: v };
      return FAIL;
    }
    case "UnaryExpression": {
      const arg = evalNode(node.argument as EsNode, depth + 1);
      if (!arg.ok || typeof arg.value !== "number") return FAIL;
      if (node.operator === "-") return { ok: true, value: -arg.value };
      if (node.operator === "+") return arg;
      return FAIL;
    }
    case "TemplateLiteral": {
      const quasis = node.quasis as Array<{ value: { cooked?: string | null } }>;
      if ((node.expressions as unknown[]).length > 0 || quasis.length !== 1) return FAIL;
      const cooked = quasis[0]!.value.cooked;
      return typeof cooked === "string" ? { ok: true, value: cooked } : FAIL;
    }
    case "ArrayExpression": {
      const out: PropValue[] = [];
      for (const el of node.elements as Array<EsNode | null>) {
        const r = evalNode(el, depth + 1);
        if (!r.ok) return FAIL;
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
    case "ObjectExpression": {
      const out: Record<string, PropValue> = {};
      for (const prop of node.properties as EsNode[]) {
        if (prop.type !== "Property" || prop.kind !== "init" || prop.method || prop.shorthand || prop.computed) return FAIL;
        const key = prop.key as EsNode;
        let name: string;
        if (key.type === "Identifier") name = key.name as string;
        else if (key.type === "Literal" && (typeof key.value === "string" || typeof key.value === "number"))
          name = String(key.value);
        else return FAIL;
        const r = evalNode(prop.value as EsNode, depth + 1);
        if (!r.ok) return FAIL;
        setOwn(out, name, r.value);
      }
      return { ok: true, value: out };
    }
    default:
      return FAIL;
  }
}

/** `__proto__` as a plain key must not touch the prototype chain. */
function setOwn(obj: Record<string, PropValue>, key: string, value: PropValue): void {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/* ------------------------------------------------------------------ */
/* Source-text literal parser                                           */
/* ------------------------------------------------------------------ */

class LiteralParser {
  pos = 0;
  constructor(private readonly src: string) {}

  parse(): LiteralResult {
    try {
      this.ws();
      const value = this.value(0);
      this.ws();
      return this.pos === this.src.length ? { ok: true, value } : FAIL;
    } catch {
      return FAIL;
    }
  }

  private fail(): never {
    throw new SyntaxError("not a literal");
  }

  private ws(): void {
    const s = this.src;
    for (;;) {
      const c = s[this.pos];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") this.pos++;
      else if (c === "/" && s[this.pos + 1] === "*") {
        const end = s.indexOf("*/", this.pos + 2);
        if (end < 0) this.fail();
        this.pos = end + 2;
      } else if (c === "/" && s[this.pos + 1] === "/") {
        const end = s.indexOf("\n", this.pos);
        this.pos = end < 0 ? s.length : end + 1;
      } else return;
    }
  }

  private value(depth: number): PropValue {
    if (depth > 64) this.fail();
    const s = this.src;
    const c = s[this.pos];
    if (c === '"' || c === "'") return this.string(c);
    if (c === "`") return this.template();
    if (c === "[") return this.array(depth);
    if (c === "{") return this.object(depth);
    if (c === "-" || c === "+" || c === "." || (c !== undefined && c >= "0" && c <= "9")) return this.number();
    const word = /^[A-Za-z_$][\w$]*/.exec(s.slice(this.pos))?.[0];
    if (word === "true" || word === "false" || word === "null") {
      this.pos += word.length;
      return word === "true" ? true : word === "false" ? false : null;
    }
    return this.fail();
  }

  private number(): number {
    const m = /^[+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(this.src.slice(this.pos));
    if (!m) this.fail();
    this.pos += m[0].length;
    const n = Number(m[0]);
    if (!Number.isFinite(n)) this.fail();
    return n;
  }

  private string(quote: string): string {
    const s = this.src;
    let out = "";
    this.pos++;
    for (;;) {
      const c = s[this.pos];
      if (c === undefined || c === "\n") this.fail();
      this.pos++;
      if (c === quote) return out;
      if (c !== "\\") {
        out += c;
        continue;
      }
      out += this.escape();
    }
  }

  private escape(): string {
    const s = this.src;
    const e = s[this.pos++];
    switch (e) {
      case "n":
        return "\n";
      case "t":
        return "\t";
      case "r":
        return "\r";
      case "b":
        return "\b";
      case "f":
        return "\f";
      case "v":
        return "\v";
      case "0":
        return "\0";
      case "\n":
        return "";
      case "u": {
        if (s[this.pos] === "{") {
          const end = s.indexOf("}", this.pos);
          const hex = s.slice(this.pos + 1, end);
          if (end < 0 || !/^[0-9a-fA-F]{1,6}$/.test(hex)) this.fail();
          this.pos = end + 1;
          return String.fromCodePoint(parseInt(hex, 16));
        }
        const hex = s.slice(this.pos, this.pos + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail();
        this.pos += 4;
        return String.fromCharCode(parseInt(hex, 16));
      }
      case "x": {
        const hex = s.slice(this.pos, this.pos + 2);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) this.fail();
        this.pos += 2;
        return String.fromCharCode(parseInt(hex, 16));
      }
      case undefined:
        return this.fail();
      default:
        return e;
    }
  }

  private template(): string {
    const s = this.src;
    let out = "";
    this.pos++;
    for (;;) {
      const c = s[this.pos];
      if (c === undefined) this.fail();
      this.pos++;
      if (c === "`") return out;
      if (c === "$" && s[this.pos] === "{") this.fail();
      out += c === "\\" ? this.escape() : c;
    }
  }

  private array(depth: number): PropValue[] {
    const out: PropValue[] = [];
    this.pos++;
    for (;;) {
      this.ws();
      if (this.src[this.pos] === "]") {
        this.pos++;
        return out;
      }
      out.push(this.value(depth + 1));
      this.ws();
      const c = this.src[this.pos];
      if (c === ",") this.pos++;
      else if (c !== "]") this.fail();
    }
  }

  private object(depth: number): Record<string, PropValue> {
    const out: Record<string, PropValue> = {};
    this.pos++;
    for (;;) {
      this.ws();
      const c = this.src[this.pos];
      if (c === "}") {
        this.pos++;
        return out;
      }
      let key: string;
      if (c === '"' || c === "'") key = this.string(c);
      else {
        const m = /^(?:[A-Za-z_$][\w$]*|\d+)/.exec(this.src.slice(this.pos));
        if (!m) this.fail();
        key = m[0];
        this.pos += key.length;
      }
      this.ws();
      if (this.src[this.pos] !== ":") this.fail();
      this.pos++;
      this.ws();
      setOwn(out, key, this.value(depth + 1));
      this.ws();
      const n = this.src[this.pos];
      if (n === ",") this.pos++;
      else if (n !== "}") this.fail();
    }
  }
}

/** Parse a JS literal from source text (JSON plus single quotes, unquoted keys, trailing commas, comments). */
export function parseLiteral(source: string): LiteralResult {
  return new LiteralParser(source).parse();
}

const IDENT = /^[A-Za-z_$][\w$]*$/;

/** Format a literal as idiomatic JS source: `{ a: 1, "b-c": [1, 2] }`. */
export function formatLiteral(value: PropValue): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `[${value.map(formatLiteral).join(", ")}]`;
  const entries = Object.entries(value);
  if (entries.length === 0) return "{}";
  return `{ ${entries.map(([k, v]) => `${IDENT.test(k) ? k : JSON.stringify(k)}: ${formatLiteral(v)}`).join(", ")} }`;
}

/** Build a minimal ESTree `Program` for a literal, mirroring what micromark attaches. */
export function estreeFromLiteral(value: PropValue): unknown {
  return {
    type: "Program",
    sourceType: "module",
    comments: [],
    body: [{ type: "ExpressionStatement", expression: toEs(value) }],
  };
}

function toEs(value: PropValue): unknown {
  if (Array.isArray(value)) return { type: "ArrayExpression", elements: value.map(toEs) };
  if (value !== null && typeof value === "object") {
    return {
      type: "ObjectExpression",
      properties: Object.entries(value).map(([k, v]) => ({
        type: "Property",
        kind: "init",
        method: false,
        shorthand: false,
        computed: false,
        key: IDENT.test(k) ? { type: "Identifier", name: k } : { type: "Literal", value: k, raw: JSON.stringify(k) },
        value: toEs(v),
      })),
    };
  }
  if (typeof value === "number" && value < 0) {
    return { type: "UnaryExpression", operator: "-", prefix: true, argument: toEs(-value) };
  }
  return { type: "Literal", value, raw: formatLiteral(value) };
}
