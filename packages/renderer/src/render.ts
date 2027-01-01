import type { Root, Nodes as MdastNodes, RootContent } from "mdast";
import type { Element, ElementContent, Nodes, Root as HastRoot, Properties } from "hast";
import { defaultHandlers, toHast as mdastToHast, type Handler, type State } from "mdast-util-to-hast";
import { raw } from "hast-util-raw";
import { fromHtml } from "hast-util-from-html";
import { h } from "hastscript";
import { readJsxProps, type Callout, type MdxComponentSpec, type PropValue, type MdxPipeline, type RaastaPipeline, type TextDirection } from "@raasta/core";
import { fenceName, highlightFence } from "@raasta/core/code";
import { liftCallouts } from "./callouts.js";
import { orderedMarkerDigits } from "./lists.js";
import { applyDirections } from "./bidi.js";
import { renderMath } from "./math.js";
import { sanitizeTree } from "./sanitize.js";
import type { RenderContext } from "./options.js";

export type Entry =
  | { kind: "math"; tex: string; display: boolean }
  | { kind: "component"; spec: MdxComponentSpec; props: Record<string, PropValue>; inline: boolean }
  | { kind: "mermaid"; code: string };

/** Return true to keep the sanitized children and supply a custom representation of this component. */
export type ComponentHandler = (element: Element, spec: MdxComponentSpec, props: Record<string, PropValue>) => boolean;

export interface BuildState {
  handleComponent?: ComponentHandler;
  ctx: RenderContext;
  nonce: string;
  entries: Entry[];
  /** Pending async `resolveUrl` results, referenced by `data-rst-src="<nonce>:<i>"`. */
  images: Promise<string>[];
  /** The addresses that `images` were resolved from. */
  imageSources: string[];
  hasRaw: boolean;
}

export function newState(ctx: RenderContext): BuildState {
  let nonce = "";
  const c = globalThis.crypto;
  if (c?.getRandomValues) for (const n of c.getRandomValues(new Uint32Array(2))) nonce += n.toString(36);
  else nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return { ctx, nonce, entries: [], images: [], imageSources: [], hasRaw: false };
}

function placeholder(st: BuildState, entry: Entry): string {
  st.entries.push(entry);
  return `${st.nonce}:${st.entries.length - 1}`;
}

function chip(state: State, node: MdastNodes, value: string, block: boolean): Element {
  const code: Element = {
    type: "element",
    tagName: "code",
    properties: { className: ["rst-expression"], dir: "ltr" },
    children: [{ type: "text", value }],
  };
  const el = block
    ? ({ type: "element", tagName: "div", properties: { className: ["rst-expression-block"] }, children: [code] } as Element)
    : code;
  state.patch(node, el);
  return el;
}

type JsxNode = Extract<RootContent, { type: "mdxJsxFlowElement" | "mdxJsxTextElement" }>;

function jsxHandler(st: BuildState): Handler {
  return (state, node: JsxNode) => {
    const { ctx } = st;
    const inline = node.type === "mdxJsxTextElement";
    const children = state.all(node);
    const name = node.name;
    if (!name) return children;
    if (/^[a-z]/.test(name) && !name.includes(".")) {
      if (!ctx.rawHtml) return children;
      const props: Record<string, string | boolean> = {};
      for (const attr of node.attributes) {
        if (attr.type !== "mdxJsxAttribute") continue;
        if (attr.value == null) props[attr.name] = true;
        else if (typeof attr.value === "string") props[attr.name] = attr.value;
      }
      let el: Element;
      try {
        el = h(name, props, children) as Element;
      } catch {
        return children;
      }
      state.patch(node, el);
      return el;
    }
    const spec = ctx.registry.get(name);
    if (!spec) {
      if (ctx.target !== "editor") return children;
      const el: Element = {
        type: "element",
        tagName: inline ? "span" : "div",
        properties: { className: ["rst-component-unknown"], dataComponentUnknown: name },
        children: [
          { type: "element", tagName: "span", properties: { className: ["rst-component-unknown-label"], dir: "ltr" }, children: [{ type: "text", value: `<${name}>` }] },
          ...children,
        ],
      };
      state.patch(node, el);
      return el;
    }
    const { props } = readJsxProps(node, spec);
    const el: Element = {
      type: "element",
      tagName: inline || spec.kind === "text" ? "span" : "div",
      properties: {
        className: ["rst-component"],
        dataComponent: name,
        dataRstPh: placeholder(st, { kind: "component", spec, props, inline }),
      },
      children,
    };
    state.patch(node, el);
    return el;
  };
}

function calloutHandler(st: BuildState): Handler {
  return (state, node: Callout) => {
    const kind = node.kind || "note";
    const titleText = node.title ?? st.ctx.messages[`callout.${kind}`] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
    const foldable = node.fold != null;
    const title: Element = {
      type: "element",
      tagName: foldable ? "summary" : "div",
      properties: { className: ["rst-callout-title"] },
      children: [{ type: "text", value: titleText }],
    };
    const body: Element = {
      type: "element",
      tagName: "div",
      properties: { className: ["rst-callout-body"] },
      children: state.wrap(state.all(node), true),
    };
    const props: Properties = { className: ["rst-callout"], dataCallout: kind };
    if (foldable) {
      props.dataCalloutFold = node.fold;
      if (node.fold === "+") props.open = true;
    }
    const el: Element = { type: "element", tagName: foldable ? "details" : "div", properties: props, children: [title, body] };
    state.patch(node, el);
    return el;
  };
}

function handlers(st: BuildState): Record<string, Handler> {
  const { ctx } = st;
  const editor = ctx.target === "editor";
  return {
    yaml: () => undefined,
    toml: () => undefined,
    code(state, node: { lang?: string | null; value: string } & MdastNodes) {
      if (ctx.mermaid && /^mermaid$/i.test(node.lang ?? "")) {
        const id = placeholder(st, { kind: "mermaid", code: node.value });
        const el: Element = {
          type: "element",
          tagName: "div",
          properties: {
            className: ["rst-mermaid"],
            dataRstMermaidId: id,
            dataMermaidState: "pending",
            dir: "ltr",
          },
          children: [
            {
              type: "element",
              tagName: "pre",
              properties: { className: ["rst-mermaid-fallback"] },
              children: [
                {
                  type: "element",
                  tagName: "code",
                  properties: {},
                  children: [{ type: "text", value: node.value }],
                },
              ],
            },
          ],
        };
        state.patch(node, el);
        return el;
      }
      const pre = defaultHandlers.code(state, { ...node, lang: fenceName(node.lang ?? "") } as never) as Element;
      const header = h("div.rst-code-header", node.lang ? [h("span.rst-code-language", node.lang)] : []);
      const block = h("div.rst-code-block", { dir: "ltr" }, [header, pre]);
      state.patch(node, block);
      return block;
    },
    math(state, node: { value: string } & MdastNodes) {
      const el: Element = ctx.math
        ? { type: "element", tagName: "div", properties: { className: ["rst-math", "rst-math-display"], dir: "ltr", dataRstPh: placeholder(st, { kind: "math", tex: node.value, display: true }) }, children: [] }
        : { type: "element", tagName: "pre", properties: { className: ["rst-math-source"] }, children: [{ type: "element", tagName: "code", properties: { className: ["language-math"] }, children: [{ type: "text", value: node.value }] }] };
      state.patch(node, el);
      return el;
    },
    inlineMath(state, node: { value: string } & MdastNodes) {
      const el: Element = ctx.math
        ? { type: "element", tagName: "span", properties: { className: ["rst-math", "rst-math-inline"], dir: "ltr", dataRstPh: placeholder(st, { kind: "math", tex: node.value, display: false }) }, children: [] }
        : { type: "element", tagName: "code", properties: { className: ["language-math"] }, children: [{ type: "text", value: node.value }] };
      state.patch(node, el);
      return el;
    },
    callout: calloutHandler(st),
    html(state, node: { value: string } & MdastNodes, parent) {
      if (ctx.rawHtml) {
        st.hasRaw = true;
        return { type: "raw", value: node.value } as unknown as Element;
      }
      return editor ? chip(state, node, node.value, parent?.type === "root") : undefined;
    },
    mdxjsEsm: (state, node: { value: string } & MdastNodes) => (editor ? chip(state, node, node.value, true) : undefined),
    mdxFlowExpression: (state, node: { value: string } & MdastNodes) => (editor ? chip(state, node, `{${node.value}}`, true) : undefined),
    mdxTextExpression: (state, node: { value: string } & MdastNodes) => (editor ? chip(state, node, `{${node.value}}`, false) : undefined),
    mdxJsxFlowElement: jsxHandler(st),
    mdxJsxTextElement: jsxHandler(st),
  };
}

function annotateLines(tree: HastRoot, nested: boolean): void {
  const mark = (el: Element) => {
    const pos = el.position;
    if (!pos) return;
    el.properties.dataSourceLine = pos.start.line;
    el.properties.dataSourceEndLine = pos.end.line;
  };
  for (const child of tree.children) if (child.type === "element") mark(child);
  const walk = (node: Nodes) => {
    if (node.type === "element" && (node.tagName === "tr" || node.tagName === "li" ||
      (nested && /^(p|pre|h[1-6])$/.test(node.tagName)))) mark(node);
    if ("children" in node) for (const c of node.children) walk(c as Nodes);
  };
  walk(tree);
}

function parseForRender(pipeline: MdxPipeline, source: string): Root | null {
  const parser = pipeline as Partial<RaastaPipeline>;
  return typeof parser.parseTree === "function" ? parser.parseTree(source) : pipeline.parse(source).tree;
}

/** Parse to mdast, falling back to plain GFM when MDX syntax is broken. */
export function parseInput(input: string | Root, ctx: RenderContext): Root {
  let tree: Root | null;
  if (typeof input === "string") {
    tree = parseForRender(ctx.pipeline, input);
    if (!tree) tree = parseForRender(ctx.fallbackPipeline(), input) ?? { type: "root", children: [] };
  } else {
    tree = input;
  }
  return ctx.callouts ? liftCallouts(tree) : tree;
}

export interface BuildResult {
  tree: HastRoot;
  state: BuildState;
  lastDir: TextDirection;
}

/**
 * mdast → sanitized hast. Math and (in `html` mode) string-rendered components are filled in
 * after sanitization so trusted KaTeX markup survives while user HTML does not.
 */
export function buildHast(tree: Root, ctx: RenderContext, mode: "html" | "dom", fallbackDir: TextDirection = ctx.dir, st = newState(ctx)): BuildResult {
  let hast = mdastToHast(tree, {
    handlers: handlers(st),
    allowDangerousHtml: ctx.rawHtml,
    footnoteLabel: ctx.messages["renderer.footnotes"] ?? "Footnotes",
    unknownHandler: (state, node) => {
      if ("children" in node) return state.all(node);
      if ("value" in node && typeof node.value === "string") return { type: "text", value: node.value };
      return undefined;
    },
  }) as HastRoot;
  if (hast.type !== "root") hast = { type: "root", children: [hast as unknown as ElementContent] };
  if (ctx.sourceLines) annotateLines(hast, ctx.target === "editor");
  if (st.hasRaw) hast = raw(hast) as HastRoot;
  if (ctx.resolveUrl) resolveImages(hast, ctx.resolveUrl, mode, st);
  hast = sanitizeTree(hast, ctx.schema);
  const lastDir = applyDirections(hast, fallbackDir);
  fillPlaceholders(hast, st, mode);
  return { tree: hast, state: st, lastDir };
}

/**
 * Runs before sanitization so host schemes (`s3://`, CMS ids) can be mapped to displayable URLs;
 * the sanitizer then vets the result. Async results are finished in `hydrate` via `data-rst-src`.
 */
function resolveImages(tree: Nodes, resolve: NonNullable<RenderContext["resolveUrl"]>, mode: "html" | "dom", st: BuildState): void {
  if (tree.type === "element" && tree.tagName === "img" && typeof tree.properties.src === "string") {
    const src = tree.properties.src;
    let r: string | Promise<string> | undefined;
    try {
      r = resolve(src);
    } catch {
      r = undefined;
    }
    if (typeof r === "string") tree.properties.src = r;
    else if (r && mode === "html") Promise.resolve(r).catch(() => {});
    else if (r) {
      st.images.push(Promise.resolve(r));
      st.imageSources.push(src);
      tree.properties.dataRstSrc = `${st.nonce}:${st.images.length - 1}`;
      delete tree.properties.src;
    }
  }
  if ("children" in tree) for (const c of tree.children) resolveImages(c as Nodes, resolve, mode, st);
}

function highlightCodeBlock(pre: Element, scheme: RenderContext["codeScheme"]): void {
  const code = pre.children[0];
  if (code?.type !== "element" || code.tagName !== "code" || code.children.length !== 1) return;
  const text = code.children[0];
  const classes = code.properties.className;
  if (text?.type !== "text" || !Array.isArray(classes)) return;
  const lang = classes.find((name) => typeof name === "string" && name.startsWith("language-"));
  if (typeof lang !== "string") return;

  // Keep code as text nodes, including any HTML-looking strings inside a token.
  const tokens: ElementContent[] = [];
  let end = 0;
  try {
    highlightFence(lang.slice("language-".length), text.value, (from, to, style) => {
      if (from > end) tokens.push({ type: "text", value: text.value.slice(end, from) });
      tokens.push({
        type: "element",
        tagName: "span",
        properties: { className: style.split(" ") },
        children: [{ type: "text", value: text.value.slice(from, to) }],
      });
      end = to;
    });
  } catch {
    // A parser failure must leave the original code readable.
    return;
  }
  if (!tokens.length) return;
  if (end < text.value.length) tokens.push({ type: "text", value: text.value.slice(end) });
  if (scheme) code.properties.dataRstScheme = scheme;
  code.children = tokens;
}

function fillPlaceholders(tree: HastRoot, st: BuildState, mode: "html" | "dom"): void {
  const { ctx } = st;
  const walk = (node: Nodes) => {
    if (node.type === "element") {
      const p = node.properties;
      if (ctx.justifyParagraphs && node.tagName === "p") p.dataRstJustify = "";
      if (node.tagName === "pre") highlightCodeBlock(node, ctx.codeScheme);
      if (node.tagName === "img") p.loading = "lazy";
      if (node.tagName === "ol") {
        const count = node.children.filter((child) => child.type === "element" && child.tagName === "li").length;
        const digits = orderedMarkerDigits(Number(p.start ?? 1), count);
        if (digits) p.dataRstDigits = digits;
      }
      const mermaidId = p.dataRstMermaidId;
      if (mermaidId != null) {
        const [nonce, idx] = String(mermaidId).split(":");
        const entry = nonce === st.nonce ? st.entries[Number(idx)] : undefined;
        if (!entry || entry.kind !== "mermaid") {
          delete p.dataRstMermaidId;
          delete p.dataMermaidState;
        }
      }
      const ph = p.dataRstPh;
      if (ph != null) {
        const [nonce, idx] = String(ph).split(":");
        const entry = nonce === st.nonce ? st.entries[Number(idx)] : undefined;
        if (!entry) delete p.dataRstPh;
        else if (entry.kind === "math") {
          delete p.dataRstPh;
          node.children = renderMath(entry.tex, entry.display);
          return;
        } else if (entry.kind === "component" && mode === "html") {
          delete p.dataRstPh;
          for (const c of node.children) walk(c as Nodes);
          if (!st.handleComponent?.(node, entry.spec, entry.props)) renderComponentHtml(node, entry, st);
          return;
        }
      }
    }
    if ("children" in node) for (const c of node.children) walk(c as Nodes);
  };
  walk(tree);
}

function renderComponentHtml(el: Element, entry: Extract<Entry, { kind: "component" }>, st: BuildState): void {
  const render = entry.spec.render;
  if (!render) return;
  let out: unknown;
  try {
    out = render.call(entry.spec, {
      props: entry.props,
      children: null,
      dir: (el.properties.dir as TextDirection) ?? st.ctx.dir,
      locale: st.ctx.locale,
      target: st.ctx.target,
    });
  } catch {
    return;
  }
  if (typeof out !== "string") return;
  const frag = sanitizeTree(fromHtml(out, { fragment: true }) as HastRoot, st.ctx.schema);
  const slot = findSlot(frag);
  if (slot) slot.children.push(...el.children);
  else frag.children.push(...(el.children as typeof frag.children));
  el.children = frag.children as ElementContent[];
}

function findSlot(node: Nodes): Element | null {
  if (node.type === "element" && node.properties.dataRstSlot === "children") return node;
  if ("children" in node) {
    for (const c of node.children) {
      const f = findSlot(c as Nodes);
      if (f) return f;
    }
  }
  return null;
}

/** Wrap in `.rst-content` when requested. */
export function wrap(tree: HastRoot, ctx: RenderContext): HastRoot {
  if (!ctx.wrapper) return tree;
  const props: Properties = { className: ["rst-content"], dir: ctx.dir };
  if (ctx.lang) props.lang = ctx.lang;
  return { type: "root", children: [{ type: "element", tagName: "div", properties: props, children: tree.children as ElementContent[] }] };
}
