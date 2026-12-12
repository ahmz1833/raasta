/**
 * LOCKED CONTRACT (Phase 0). The mdast⇄PM bridge, input rules, node views,
 * menus and E2E selectors all depend on these node/mark names and attrs.
 * Additive changes only; coordinate before renaming.
 */
import { Schema, type DOMOutputSpec, type Node, type NodeSpec, type MarkSpec } from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";
import { isSafeUrl } from "@raasta/core";

/** Legacy block direction override. The bidi plugin resolves automatic direction. */
const dirAttr = { dir: { default: "auto" as "auto" | "rtl" | "ltr" } };

function withDir(attrs: Record<string, unknown>, dir: string): Record<string, unknown> {
  return dir === "auto" ? attrs : { ...attrs, dir };
}

const getDir = (el: HTMLElement) => {
  const d = el.getAttribute("dir");
  return d === "rtl" || d === "ltr" ? d : "auto";
};

export function hasTaskItems(list: Node): boolean {
  return list.children.some((item) => typeof item.attrs.checked === "boolean");
}

export const nodes: Record<string, NodeSpec> = {
  doc: { content: "frontmatter? block+" },

  paragraph: {
    content: "inline*",
    group: "block",
    attrs: { ...dirAttr },
    parseDOM: [{ tag: "p", getAttrs: (el) => ({ dir: getDir(el as HTMLElement) }) }],
    toDOM: (n): DOMOutputSpec => ["p", withDir({}, n.attrs.dir), 0],
  },

  heading: {
    content: "inline*",
    group: "block",
    defining: true,
    attrs: { level: { default: 1 }, ...dirAttr },
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      getAttrs: (el: HTMLElement) => ({ level, dir: getDir(el) }),
    })),
    toDOM: (n): DOMOutputSpec => [`h${n.attrs.level}`, withDir({}, n.attrs.dir), 0],
  },

  blockquote: {
    content: "block+",
    group: "block",
    defining: true,
    attrs: { ...dirAttr },
    parseDOM: [{ tag: "blockquote", getAttrs: (el) => ({ dir: getDir(el as HTMLElement) }) }],
    toDOM: (n): DOMOutputSpec => ["blockquote", withDir({}, n.attrs.dir), 0],
  },

  /** `> [!kind]± title` */
  callout: {
    content: "block+",
    group: "block",
    defining: true,
    attrs: { kind: { default: "note" }, title: { default: null }, fold: { default: null }, ...dirAttr },
    parseDOM: [
      {
        tag: "div[data-callout]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          return { kind: e.dataset.callout ?? "note", title: e.dataset.title ?? null, dir: getDir(e) };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => [
      "div",
      withDir({ class: "rst-callout", "data-callout": n.attrs.kind }, n.attrs.dir),
      ["div", { class: "rst-callout-body" }, 0],
    ],
  },

  horizontal_rule: {
    group: "block",
    parseDOM: [{ tag: "hr" }],
    toDOM: () => ["hr"],
  },

  /** Rendered by a CodeMirror island node view; `toDOM` is the fallback / clipboard form. */
  code_block: {
    content: "text*",
    marks: "",
    group: "block",
    code: true,
    defining: true,
    isolating: true,
    attrs: { lang: { default: "" }, meta: { default: "" } },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (el) => {
          const code = (el as HTMLElement).querySelector("code");
          const m = /language-([\w+#.-]+)/.exec(code?.className ?? "");
          return { lang: (el as HTMLElement).dataset.lang ?? m?.[1] ?? "" };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => ["pre", { dir: "ltr", "data-lang": n.attrs.lang }, ["code", 0]],
  },

  /** `$$ … $$`. Content is raw TeX. */
  math_block: {
    content: "text*",
    marks: "",
    group: "block",
    code: true,
    defining: true,
    isolating: true,
    attrs: { meta: { default: "" } },
    parseDOM: [{ tag: "div[data-math-block]", preserveWhitespace: "full" }],
    toDOM: (): DOMOutputSpec => ["div", { "data-math-block": "", dir: "ltr" }, 0],
  },

  /**
   * Verbatim source preserved as an editable island: raw HTML, unknown JSX,
   * ESM, expressions, or any mdast construct the WYSIWYG schema cannot model.
   */
  raw_block: {
    content: "text*",
    marks: "",
    group: "block",
    code: true,
    defining: true,
    isolating: true,
    attrs: { format: { default: "html" as "html" | "jsx" | "esm" | "expression" | "markdown" } },
    parseDOM: [
      {
        tag: "div[data-raw-block]",
        preserveWhitespace: "full",
        getAttrs: (el) => ({ format: (el as HTMLElement).dataset.rawBlock || "html" }),
      },
    ],
    toDOM: (n): DOMOutputSpec => ["div", { "data-raw-block": n.attrs.format, dir: "ltr" }, 0],
  },

  /** YAML front matter; only valid as the first child of `doc`. */
  frontmatter: {
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    isolating: true,
    parseDOM: [{ tag: "div[data-frontmatter]", preserveWhitespace: "full" }],
    toDOM: (): DOMOutputSpec => ["div", { "data-frontmatter": "", dir: "ltr" }, 0],
  },

  /** Registered JSX component used as a block. Children allowed only if the spec says so. */
  component_block: {
    content: "block*",
    group: "block",
    defining: true,
    isolating: true,
    attrs: {
      name: { default: "" },
      /** Record<string, PropValue> */
      props: { default: {} },
      /** Attribute source verbatim, used when props cannot be round-tripped literally. */
      rawAttrs: { default: null as string | null },
    },
    parseDOM: [
      {
        tag: "div[data-component]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          let props = {};
          try {
            props = JSON.parse(e.dataset.props ?? "{}");
          } catch {
            /* keep empty props on malformed clipboard data */
          }
          return { name: e.dataset.component ?? "", props };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => [
      "div",
      { "data-component": n.attrs.name, "data-props": JSON.stringify(n.attrs.props) },
      0,
    ],
  },

  bullet_list: {
    content: "list_item+",
    group: "block",
    attrs: { tight: { default: true }, bullet: { default: "-" }, ...dirAttr },
    parseDOM: [{ tag: "ul", getAttrs: (el) => ({ dir: getDir(el as HTMLElement) }) }],
    toDOM: (n): DOMOutputSpec => [
      "ul",
      withDir({
        "data-tight": n.attrs.tight ? "true" : null,
        "data-task-list": hasTaskItems(n) ? "true" : null,
      }, n.attrs.dir),
      0,
    ],
  },

  ordered_list: {
    content: "list_item+",
    group: "block",
    attrs: { order: { default: 1 }, tight: { default: true }, delimiter: { default: "." }, ...dirAttr },
    parseDOM: [
      {
        tag: "ol",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          return { order: e.hasAttribute("start") ? Number(e.getAttribute("start")) : 1, dir: getDir(e) };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => [
      "ol",
      withDir({ start: n.attrs.order === 1 ? null : n.attrs.order, "data-tight": n.attrs.tight ? "true" : null }, n.attrs.dir),
      0,
    ],
  },

  /** `checked: null` = plain item, boolean = task item. */
  list_item: {
    content: "paragraph block*",
    defining: true,
    attrs: { checked: { default: null as boolean | null }, ...dirAttr },
    parseDOM: [
      {
        tag: "li",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          const c = e.dataset.checked;
          return { checked: c === "true" ? true : c === "false" ? false : null, dir: getDir(e) };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => [
      "li",
      withDir({ "data-checked": n.attrs.checked == null ? null : String(n.attrs.checked) }, n.attrs.dir),
      0,
    ],
  },

  ...tableNodes({
    tableGroup: "block",
    cellContent: "inline*",
    cellAttributes: {
      align: {
        default: null,
        getFromDOM: (el) => el.getAttribute("data-align") || (el as HTMLElement).style.textAlign || el.getAttribute("align") || null,
        setDOMAttr: (value, attrs) => {
          if (value) attrs["data-align"] = String(value);
        },
      },
      dir: {
        default: "auto",
        getFromDOM: (el) => getDir(el as HTMLElement),
        setDOMAttr: (value, attrs) => {
          if (value && value !== "auto") attrs.dir = value;
        },
      },
    },
  }),

  text: { group: "inline" },

  image: {
    inline: true,
    group: "inline",
    draggable: true,
    attrs: { src: { default: "" }, alt: { default: "" }, title: { default: null } },
    parseDOM: [
      {
        tag: "img[src]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          const src = e.getAttribute("src") ?? "";
          if (!src || !isSafeUrl(src, "image")) return false;
          return { src, alt: e.getAttribute("alt") ?? "", title: e.getAttribute("title") };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => {
      const src = String(n.attrs.src ?? "");
      if (src && isSafeUrl(src, "image")) return ["img", { src, alt: n.attrs.alt, title: n.attrs.title }];
      return ["img", { alt: n.attrs.alt, title: n.attrs.title, ...(src ? { "data-unsafe-src": "" } : {}) }];
    },
  },

  hard_break: {
    inline: true,
    group: "inline",
    selectable: false,
    parseDOM: [{ tag: "br" }],
    toDOM: () => ["br"],
  },

  /** `$…$`. Atom edited via an inline popover / island. */
  math_inline: {
    inline: true,
    group: "inline",
    atom: true,
    attrs: { tex: { default: "" } },
    parseDOM: [
      { tag: "span[data-math-inline]", getAttrs: (el) => ({ tex: (el as HTMLElement).dataset.tex ?? el.textContent ?? "" }) },
    ],
    toDOM: (n): DOMOutputSpec => ["span", { "data-math-inline": "", "data-tex": n.attrs.tex, dir: "ltr" }, n.attrs.tex],
  },

  /** Inline raw HTML / unknown inline JSX / inline expression, kept verbatim. */
  raw_inline: {
    inline: true,
    group: "inline",
    atom: true,
    attrs: { format: { default: "html" }, value: { default: "" } },
    parseDOM: [
      {
        tag: "span[data-raw-inline]",
        getAttrs: (el) => ({ format: (el as HTMLElement).dataset.rawInline || "html", value: el.textContent ?? "" }),
      },
    ],
    toDOM: (n): DOMOutputSpec => ["span", { "data-raw-inline": n.attrs.format, dir: "ltr" }, n.attrs.value],
  },

  /** Registered inline (text) JSX component. `children` is inline Markdown source. */
  component_inline: {
    inline: true,
    group: "inline",
    atom: true,
    attrs: { name: { default: "" }, props: { default: {} }, children: { default: "" }, rawAttrs: { default: null } },
    parseDOM: [
      {
        tag: "span[data-component]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          let props = {};
          try {
            props = JSON.parse(e.dataset.props ?? "{}");
          } catch {
            /* keep empty props on malformed clipboard data */
          }
          return { name: e.dataset.component ?? "", props, children: e.dataset.children ?? "" };
        },
      },
    ],
    toDOM: (n): DOMOutputSpec => [
      "span",
      {
        "data-component": n.attrs.name,
        "data-props": JSON.stringify(n.attrs.props),
        "data-children": n.attrs.children,
      },
      n.attrs.children || n.attrs.name,
    ],
  },
};

export const marks: Record<string, MarkSpec> = {
  link: {
    attrs: { href: {}, title: { default: null } },
    inclusive: false,
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          const href = e.getAttribute("href") ?? "";
          if (!href || !isSafeUrl(href, "link")) return false;
          return { href, title: e.getAttribute("title") };
        },
      },
    ],
    toDOM: (m): DOMOutputSpec => {
      const href = String(m.attrs.href ?? "");
      if (href && isSafeUrl(href, "link")) {
        return ["a", { href, title: m.attrs.title, rel: "noopener noreferrer nofollow" }, 0];
      }
      return ["a", { title: m.attrs.title, ...(href ? { "data-unsafe-href": "" } : {}), rel: "noopener noreferrer nofollow" }, 0];
    },
  },
  em: {
    parseDOM: [{ tag: "i" }, { tag: "em" }, { style: "font-style=italic" }],
    toDOM: (): DOMOutputSpec => ["em", 0],
  },
  strong: {
    parseDOM: [
      { tag: "strong" },
      // Google Docs wraps everything in <b style="font-weight:normal">.
      { tag: "b", getAttrs: (el) => (el as HTMLElement).style.fontWeight !== "normal" && null },
      { style: "font-weight=400", clearMark: (m) => m.type.name === "strong" },
      { style: "font-weight", getAttrs: (v) => /^(bold(er)?|[5-9]\d{2,})$/.test(v as string) && null },
    ],
    toDOM: (): DOMOutputSpec => ["strong", 0],
  },
  strike: {
    parseDOM: [{ tag: "s" }, { tag: "del" }, { tag: "strike" }, { style: "text-decoration=line-through" }],
    toDOM: (): DOMOutputSpec => ["del", 0],
  },
  code: {
    // Coexists with link/strong/em: `**`x`**` and [`x`](url) are valid Markdown nesting.
    code: true,
    parseDOM: [{ tag: "code" }],
    toDOM: (): DOMOutputSpec => ["code", { dir: "ltr" }, 0],
  },
};

export const schema = new Schema({ nodes, marks });

export type RaastaSchema = typeof schema;
