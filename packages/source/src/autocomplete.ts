import {
  autocompletion,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import type { Extension } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { localize, type ComponentRegistry, type Locale, type MdxComponentSpec, type PropSpec } from "@raasta/core";
import { FENCE_LANGUAGES, scanJsxTag } from "./language.js";
import { treeUpTo } from "./syntax.js";

export interface CompletionEnv {
  registry: ComponentRegistry;
  locale: Locale;
  jsx: boolean;
  callouts: boolean;
  t(key: string): string;
}

const CODE_NODES = new Set(["FencedCode", "CodeBlock", "InlineCode", "MathBlock", "InlineMath", "FrontMatter", "Esm"]);

function inCode(ctx: CompletionContext): boolean {
  const tree = treeUpTo(ctx.state, ctx.pos, 20);
  for (let n: SyntaxNode | null = tree.resolveInner(ctx.pos, -1); n; n = n.parent) {
    if (CODE_NODES.has(n.name) && n.from < ctx.pos) return true;
  }
  return false;
}

export const CALLOUT_KINDS = ["note", "tip", "info", "warning", "danger", "important", "caution"];

function fenceSource(ctx: CompletionContext): CompletionResult | null {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const m = /^[ \t]*(?:>[ \t]?)*(?:`{3,}|~{3,})([\w+#-]*)$/.exec(line.text.slice(0, ctx.pos - line.from));
  if (!m) return null;
  // Only the opening fence: a closing fence has an open fence above with no close in between.
  const tree = treeUpTo(ctx.state, ctx.pos, 20);
  for (let n: SyntaxNode | null = tree.resolveInner(ctx.pos, -1); n; n = n.parent) {
    if (n.name === "FencedCode" && ctx.state.doc.lineAt(n.from).number !== line.number) return null;
  }
  return {
    from: ctx.pos - m[1]!.length,
    options: FENCE_LANGUAGES.map((label) => ({ label, type: "keyword" })),
    validFor: /^[\w+#-]*$/,
  };
}

function calloutSource(env: CompletionEnv) {
  return (ctx: CompletionContext): CompletionResult | null => {
    if (!env.callouts) return null;
    const line = ctx.state.doc.lineAt(ctx.pos);
    const m = /^[ \t]*(?:>[ \t]?)+\[!(\w*)$/.exec(line.text.slice(0, ctx.pos - line.from));
    if (!m) return null;
    const closed = line.text.slice(ctx.pos - line.from).startsWith("]");
    return {
      from: ctx.pos - m[1]!.length,
      options: CALLOUT_KINDS.map((kind) => {
        const label = env.t(`callout.${kind}`);
        return {
          label: kind,
          detail: label === `callout.${kind}` ? undefined : label,
          type: "enum",
          apply: closed ? kind : `${kind}] `,
        };
      }),
      validFor: /^\w*$/,
    };
  };
}

/** Innermost JSX element left open before `pos` (for `</` completion). */
export function unclosedTag(text: string): string | null {
  const stack: string[] = [];
  for (let i = text.indexOf("<"); i >= 0; i = text.indexOf("<", i + 1)) {
    const tag = scanJsxTag(text, i);
    if (!tag || !tag.name) continue;
    if (tag.closing) {
      const at = stack.lastIndexOf(tag.name);
      if (at >= 0) stack.length = at;
    } else if (!tag.selfClosing) stack.push(tag.name);
    i = tag.end - 1;
  }
  return stack[stack.length - 1] ?? null;
}

export interface OpenTagContext {
  name: string;
  attrs: string[];
  /** Attribute whose quoted value the cursor is in. */
  valueOf: string | null;
  /** Start of the partially typed word or value. */
  wordFrom: number;
}

/** If `pos` is inside an opening JSX tag (after its name), describe where. */
export function openTagAt(text: string, pos: number): OpenTagContext | null {
  const lt = text.lastIndexOf("<", pos - 1);
  if (lt < 0) return null;
  const m = /^<([A-Za-z][\w.:-]*)/.exec(text.slice(lt, pos));
  if (!m) return null;
  let i = lt + m[0].length;
  if (i >= pos || !/\s/.test(text[i] ?? "")) return null;
  const attrs: string[] = [];
  let quote: string | null = null;
  let quoteStart = 0;
  let depth = 0;
  let lastAttr: string | null = null;
  for (; i < pos; i++) {
    const ch = text[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (depth > 0) {
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      continue;
    }
    if (ch === ">") return null;
    if (ch === "{") depth = 1;
    else if (ch === '"' || ch === "'") {
      quote = ch;
      quoteStart = i + 1;
    } else if (/[A-Za-z_$]/.test(ch) && /[\s"'}]/.test(text[i - 1] ?? "")) {
      const a = /^[\w$:-]+/.exec(text.slice(i, pos))![0];
      if (i + a.length < pos) {
        attrs.push(a);
        lastAttr = a;
        i += a.length - 1;
      }
    }
  }
  if (depth > 0) return null;
  if (quote) return { name: m[1]!, attrs, valueOf: lastAttr, wordFrom: quoteStart };
  const word = /[\w$:-]*$/.exec(text.slice(0, pos))![0];
  if (!/\s/.test(text[pos - word.length - 1] ?? "")) return null;
  return { name: m[1]!, attrs, valueOf: null, wordFrom: pos - word.length };
}

function propTemplate(name: string, p: PropSpec): string {
  if (p.type === "boolean") return name;
  if (p.type === "number" || p.type === "json") return `${name}={\${${p.default != null ? JSON.stringify(p.default) : ""}}}`;
  const def = p.default ?? (p.type === "enum" ? p.options?.[0] : undefined);
  return `${name}="\${${def != null ? String(def).replace(/[{}]/g, "") : name}}"`;
}

/** Snippet text inserted after `<` for a registered component. */
export function componentSnippet(spec: MdxComponentSpec): string {
  const required = Object.entries(spec.props ?? {})
    .filter(([, p]) => p.required)
    .map(([n, p]) => " " + propTemplate(n, p))
    .join("");
  if (!spec.hasChildren) return `${spec.name}${required} />`;
  return spec.kind === "flow" ? `${spec.name}${required}>\n\${}\n</${spec.name}>` : `${spec.name}${required}>\${}</${spec.name}>`;
}

function jsxSource(env: CompletionEnv): CompletionSource {
  return (ctx) => {
    if (!env.jsx || inCode(ctx)) return null;
    const lookback = Math.max(0, ctx.pos - 20_000);
    const before = ctx.state.sliceDoc(lookback, ctx.pos);

    const closing = /<\/([\w.]*)$/.exec(before);
    if (closing) {
      const name = unclosedTag(before.slice(0, before.length - closing[0].length));
      if (!name) return null;
      return {
        from: ctx.pos - closing[1]!.length,
        options: [{ label: `${name}>`, type: "type", boost: 99 }],
        validFor: /^[\w.]*$/,
      };
    }

    const open = /(^|[^\\])<([A-Za-z][\w.]*)?$/.exec(before);
    if (open) {
      const typed = open[2] ?? "";
      const options: Completion[] = env.registry
        .list()
        .filter((s) => !s.hidden)
        .map((spec) =>
          snippetCompletion(componentSnippet(spec), {
            label: spec.name,
            detail: localize(spec.label, env.locale) || undefined,
            info: localize(spec.description, env.locale) || undefined,
            type: "class",
          }),
        );
      if (!options.length) return null;
      return { from: ctx.pos - typed.length, options, validFor: /^[\w.]*$/ };
    }

    const tag = openTagAt(before, before.length);
    if (!tag) return null;
    const spec = env.registry.get(tag.name);
    if (!spec?.props) return null;
    const from = lookback + tag.wordFrom;
    if (tag.valueOf) {
      const p = spec.props[tag.valueOf];
      if (!p || p.type !== "enum" || !p.options?.length) return null;
      return { from, options: p.options.map((o) => ({ label: o, type: "enum" })), validFor: /^[^"']*$/ };
    }
    const options = Object.entries(spec.props)
      .filter(([n]) => !tag.attrs.includes(n))
      .map(([n, p]) =>
        snippetCompletion(propTemplate(n, p), {
          label: n,
          detail: `${p.type}${p.required ? " *" : ""}`,
          info: localize(p.description ?? p.label, env.locale) || undefined,
          type: "property",
          boost: p.required ? 10 : 0,
        }),
      );
    return options.length ? { from, options, validFor: /^[\w$:-]*$/ } : null;
  };
}

export function completionSources(env: () => CompletionEnv): CompletionSource[] {
  return [
    (ctx) => fenceSource(ctx),
    (ctx) => calloutSource(env())(ctx),
    (ctx) => jsxSource(env())(ctx),
  ];
}

export function autocompleteExtension(env: () => CompletionEnv): Extension {
  return autocompletion({ override: completionSources(env), icons: false });
}
