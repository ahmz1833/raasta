import { commonmarkLanguage, markdown } from "@codemirror/lang-markdown";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import type { Language, LanguageSupport } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import {
  Autolink,
  Strikethrough,
  Table,
  TaskList,
  type BlockContext,
  type Element,
  type Line,
  type MarkdownConfig,
} from "@lezer/markdown";
import type { FeatureFlags } from "@raasta/core";

/* ------------------------------------------------------------------ */
/* JSX scanning (shared by the parser, autocomplete and commands)       */
/* ------------------------------------------------------------------ */

export type JsxTokenType = "JsxTagMark" | "JsxTagName" | "JsxAttrName" | "JsxAttrValue" | "JsxExpression";

export interface JsxToken {
  type: JsxTokenType;
  from: number;
  to: number;
}

export interface JsxTagScan {
  /** Offset just past the closing `>`. */
  end: number;
  name: string;
  closing: boolean;
  selfClosing: boolean;
  tokens: JsxToken[];
  /** Attribute names in order of appearance. */
  attrs: string[];
}

const NAME_START = /[A-Za-z_$]/;
const NAME_CHAR = /[\w$.:-]/;
const ATTR_CHAR = /[\w$:-]/;

function isSpace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

/**
 * End offset (exclusive) of a balanced `{…}` starting at `pos`, or -1.
 * Strings and template literals are skipped so braces inside them don't count.
 */
export function scanExpression(text: string, pos: number): number {
  if (text[pos] !== "{") return -1;
  let depth = 0;
  for (let i = pos; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i + 1;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      const close = text.indexOf(ch, i + 1);
      if (close < 0) return -1;
      i = close;
    }
  }
  return -1;
}

/**
 * Scan one JSX/HTML tag at `pos` (`<Name a="x" b={1} {...c} />`, `</Name>`, `<>`, `</>`).
 * Returns null for anything that is not a well-formed tag, which also rejects
 * autolinks (`<https://…>`) and HTML comments so other parsers can claim them.
 */
export function scanJsxTag(text: string, pos: number): JsxTagScan | null {
  if (text[pos] !== "<") return null;
  const tokens: JsxToken[] = [];
  const attrs: string[] = [];
  let i = pos + 1;
  let closing = false;
  if (text[i] === "/") {
    closing = true;
    i++;
  }
  tokens.push({ type: "JsxTagMark", from: pos, to: i });
  let name = "";
  if (text[i] !== ">") {
    if (!NAME_START.test(text[i] ?? "")) return null;
    const start = i;
    while (i < text.length && NAME_CHAR.test(text[i]!)) i++;
    name = text.slice(start, i);
    // `<https://x>` scans `https:` as a name; a namespace must be followed by a name character.
    if (name.endsWith(":") || name.endsWith(".")) return null;
    tokens.push({ type: "JsxTagName", from: start, to: i });
  }
  for (;;) {
    while (isSpace(text[i])) i++;
    const ch = text[i];
    if (ch === undefined) return null;
    if (ch === ">") {
      tokens.push({ type: "JsxTagMark", from: i, to: i + 1 });
      return { end: i + 1, name, closing, selfClosing: false, tokens, attrs };
    }
    if (ch === "/" && text[i + 1] === ">" && !closing) {
      tokens.push({ type: "JsxTagMark", from: i, to: i + 2 });
      return { end: i + 2, name, closing, selfClosing: true, tokens, attrs };
    }
    if (closing || !name) return null;
    if (ch === "{") {
      const end = scanExpression(text, i);
      if (end < 0) return null;
      tokens.push({ type: "JsxExpression", from: i, to: end });
      i = end;
      continue;
    }
    if (!ATTR_CHAR.test(ch) || /[\d-]/.test(ch)) return null;
    const attrStart = i;
    while (i < text.length && ATTR_CHAR.test(text[i]!)) i++;
    attrs.push(text.slice(attrStart, i));
    tokens.push({ type: "JsxAttrName", from: attrStart, to: i });
    let j = i;
    while (isSpace(text[j])) j++;
    if (text[j] !== "=") continue;
    j++;
    while (isSpace(text[j])) j++;
    const q = text[j];
    if (q === '"' || q === "'") {
      const close = text.indexOf(q, j + 1);
      if (close < 0) return null;
      tokens.push({ type: "JsxAttrValue", from: j, to: close + 1 });
      i = close + 1;
    } else if (q === "{") {
      const end = scanExpression(text, j);
      if (end < 0) return null;
      tokens.push({ type: "JsxExpression", from: j, to: end });
      i = end;
    } else return null;
  }
}

/* ------------------------------------------------------------------ */
/* Lezer markdown extensions                                            */
/* ------------------------------------------------------------------ */

interface ParserInput {
  read(from: number, to: number): string;
  readonly length: number;
}

/**
 * Block parsers only see one line at a time; front matter and multi-line tags
 * need lookahead to avoid committing to a block that never closes.
 */
function readAhead(cx: BlockContext, from: number, max: number): string | null {
  const input = (cx as unknown as { input?: ParserInput }).input;
  if (!input || typeof input.read !== "function") return null;
  return input.read(from, Math.min(input.length, from + max));
}

function lineDepth(line: Line): number {
  return (line as unknown as { depth: number }).depth;
}

function continues(cx: BlockContext, line: Line): boolean {
  return lineDepth(line) >= cx.depth;
}

const FrontMatter: MarkdownConfig = {
  defineNodes: [
    { name: "FrontMatter", block: true, style: tags.meta },
    { name: "FrontMatterMark", style: tags.processingInstruction },
  ],
  parseBlock: [
    {
      name: "FrontMatter",
      before: "FencedCode",
      parse(cx, line) {
        if (cx.lineStart !== 0 || !/^---[ \t]*$/.test(line.text)) return false;
        const ahead = readAhead(cx, 0, 200_000);
        let closeFrom = -1;
        let closeTo = -1;
        if (ahead != null) {
          const m = /\n((?:---|\.\.\.)[ \t]*)(?=\r?\n|$)/.exec(ahead);
          if (!m) return false;
          closeFrom = m.index + 1;
          closeTo = closeFrom + m[1]!.length;
        }
        const marks: Element[] = [cx.elt("FrontMatterMark", 0, 3)];
        let end = line.text.length;
        while (cx.nextLine()) {
          end = cx.lineStart + line.text.length;
          const isClose = closeFrom >= 0 ? cx.lineStart === closeFrom : /^(?:---|\.\.\.)[ \t]*$/.test(line.text);
          if (isClose) {
            marks.push(cx.elt("FrontMatterMark", cx.lineStart, cx.lineStart + line.text.trimEnd().length));
            cx.nextLine();
            break;
          }
        }
        cx.addElement(cx.elt("FrontMatter", 0, closeTo >= 0 ? closeTo : end, marks));
        return true;
      },
    },
  ],
};

const MATH_OPEN = /^\$\$(?![^\n]*\$)/;
const MATH_CLOSE = /^\$\$+[ \t]*$/;

const MathSyntax: MarkdownConfig = {
  defineNodes: [
    { name: "MathBlock", block: true, style: tags.special(tags.string) },
    { name: "InlineMath", style: tags.special(tags.string) },
    { name: "MathMark", style: tags.processingInstruction },
  ],
  parseBlock: [
    {
      name: "MathBlock",
      before: "FencedCode",
      parse(cx, line) {
        const rest = line.text.slice(line.pos);
        if (!MATH_OPEN.test(rest)) return false;
        const from = cx.lineStart + line.pos;
        const marks: Element[] = [cx.elt("MathMark", from, from + 2)];
        let to = cx.lineStart + line.text.length;
        while (cx.nextLine() && continues(cx, line)) {
          for (const m of line.markers) marks.push(m);
          to = cx.lineStart + line.text.length;
          const t = line.text.slice(line.pos);
          if (MATH_CLOSE.test(t)) {
            const start = cx.lineStart + line.pos;
            marks.push(cx.elt("MathMark", start, start + t.trimEnd().length));
            cx.nextLine();
            break;
          }
        }
        cx.addElement(cx.elt("MathBlock", from, to, marks));
        return true;
      },
      endLeaf: (_cx, line) => MATH_OPEN.test(line.text.slice(line.pos)),
    },
  ],
  parseInline: [
    {
      name: "InlineMath",
      before: "InlineCode",
      parse(cx, next, start) {
        if (next !== 36 /* $ */ || cx.char(start - 1) === 36) return -1;
        let len = 1;
        while (cx.char(start + len) === 36) len++;
        if (len > 2) return -1;
        const fence = "$".repeat(len);
        let i = start + len;
        while (i < cx.end) {
          const at = cx.slice(i, cx.end).indexOf(fence);
          if (at < 0) return -1;
          const p = i + at;
          let run = 0;
          while (cx.char(p + run) === 36) run++;
          if (run === len && p > start + len) {
            return cx.addElement(
              cx.elt("InlineMath", start, p + len, [
                cx.elt("MathMark", start, start + len),
                cx.elt("MathMark", p, p + len),
              ]),
            );
          }
          i = p + run;
        }
        return -1;
      },
    },
  ],
};

const JSX_LINE = /^<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>\s*$|^<\/?[A-Za-z][\w.:-]*\s*$|^<\/?>\s*$/;

function jsxElements(cx: BlockContext | { elt: BlockContext["elt"] }, offset: number, scan: JsxTagScan): Element[] {
  return scan.tokens.map((t) => cx.elt(t.type, offset + t.from, offset + t.to));
}

const Jsx: MarkdownConfig = {
  defineNodes: [
    { name: "JsxFlow", block: true },
    { name: "JsxTag" },
    { name: "JsxTagMark", style: tags.angleBracket },
    { name: "JsxTagName", style: tags.tagName },
    { name: "JsxAttrName", style: tags.attributeName },
    { name: "JsxAttrValue", style: tags.attributeValue },
    { name: "JsxExpression", style: tags.special(tags.brace) },
    { name: "Esm", block: true, style: tags.meta },
  ],
  // MDX has no indented code and treats lowercase tags as JSX instead of CommonMark HTML blocks.
  remove: ["IndentedCode", "HTMLBlock"],
  parseBlock: [
    {
      name: "Esm",
      before: "FencedCode",
      parse(cx, line) {
        if (cx.depth > 1 || line.pos !== 0 || !/^(?:import|export)\b/.test(line.text)) return false;
        const from = cx.lineStart;
        while (cx.nextLine() && line.text.trim() !== "") {
          /* consume until a blank line, like MDX */
        }
        cx.addElement(cx.elt("Esm", from, cx.prevLineEnd()));
        return true;
      },
    },
    {
      name: "JsxFlow",
      before: "FencedCode",
      parse(cx, line) {
        if (line.next !== 60 /* < */) return false;
        const from = cx.lineStart + line.pos;
        const text = readAhead(cx, from, 20_000) ?? line.text.slice(line.pos);
        const children: Element[] = [];
        let i = 0;
        let first = true;
        for (;;) {
          const scan = scanJsxTag(text, i);
          if (!scan) {
            if (first) return false;
            break;
          }
          first = false;
          children.push(cx.elt("JsxTag", from + i, from + scan.end, jsxElements(cx, from, scan)));
          i = scan.end;
          while (text[i] === " " || text[i] === "\t") i++;
          if (text[i] !== "<") break;
        }
        if (i < text.length && text[i] !== "\n" && text[i] !== "\r") return false;
        let end = from + i;
        while (cx.lineStart + line.text.length < end) {
          if (!cx.nextLine()) break;
          for (const m of line.markers) children.push(m);
        }
        end = Math.min(end, cx.lineStart + line.text.length);
        cx.nextLine();
        cx.addElement(cx.elt("JsxFlow", from, end, children));
        return true;
      },
      endLeaf: (_cx, line) => JSX_LINE.test(line.text.slice(line.pos)),
    },
  ],
  parseInline: [
    {
      name: "JsxTag",
      before: "HTMLTag",
      parse(cx, next, start) {
        if (next !== 60) return -1;
        const text = cx.slice(start, cx.end);
        const scan = scanJsxTag(text, 0);
        if (!scan) return -1;
        return cx.addElement(cx.elt("JsxTag", start, start + scan.end, jsxElements(cx, start, scan)));
      },
    },
    {
      name: "JsxExpression",
      before: "Escape",
      parse(cx, next, start) {
        if (next !== 123 /* { */) return -1;
        const end = scanExpression(cx.slice(start, cx.end), 0);
        if (end < 0) return -1;
        return cx.addElement(cx.elt("JsxExpression", start, start + end));
      },
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Fenced code languages                                                */
/* ------------------------------------------------------------------ */

const langCache = new Map<string, LanguageSupport>();

function cached(key: string, make: () => LanguageSupport): Language {
  let support = langCache.get(key);
  if (!support) langCache.set(key, (support = make()));
  return support.language;
}

/** Fence info → embedded language. Only JS/TS/JSX/HTML ship with the engine to keep the bundle small. */
export function codeLanguageFor(info: string): Language | null {
  const id = info.trim().split(/[\s{]/)[0]!.toLowerCase();
  switch (id) {
    case "js":
    case "javascript":
    case "mjs":
    case "cjs":
    case "json":
    case "json5":
      return cached("js", () => javascript());
    case "jsx":
      return cached("jsx", () => javascript({ jsx: true }));
    case "ts":
    case "typescript":
    case "mts":
    case "cts":
      return cached("ts", () => javascript({ typescript: true }));
    case "tsx":
      return cached("tsx", () => javascript({ jsx: true, typescript: true }));
    case "html":
    case "htm":
    case "xml":
    case "svg":
    case "vue":
      return cached("html", () => html());
    default:
      return null;
  }
}

/** Names offered by fence-language autocomplete. */
export const FENCE_LANGUAGES = [
  "js", "ts", "jsx", "tsx", "json", "html", "css", "bash", "sh", "python", "go", "rust", "java",
  "c", "cpp", "csharp", "php", "ruby", "sql", "yaml", "toml", "diff", "markdown", "mdx", "text",
];

export type LanguageFeatures = Pick<
  FeatureFlags,
  "gfmTables" | "taskLists" | "strikethrough" | "autolinks" | "math" | "frontmatter" | "customJsx" | "rawHtml"
>;

/** Lezer extension list for the given features (exported for tests). */
export function markdownExtensions(f: LanguageFeatures): MarkdownConfig[] {
  const exts: MarkdownConfig[] = [];
  if (f.gfmTables) exts.push(Table);
  if (f.taskLists) exts.push(TaskList);
  if (f.strikethrough) exts.push(Strikethrough);
  if (f.autolinks) exts.push(Autolink);
  if (f.frontmatter) exts.push(FrontMatter);
  if (f.math) exts.push(MathSyntax);
  if (f.customJsx) exts.push(Jsx);
  return exts;
}

export function markdownSupport(f: LanguageFeatures): LanguageSupport {
  return markdown({
    base: commonmarkLanguage,
    extensions: markdownExtensions(f),
    codeLanguages: codeLanguageFor,
    completeHTMLTags: false,
    addKeymap: false,
  });
}

/** Syntax node names whose content must stay verbatim and LTR. */
export const VERBATIM_BLOCKS = new Set([
  "FencedCode",
  "CodeBlock",
  "MathBlock",
  "FrontMatter",
  "JsxFlow",
  "Esm",
  "HTMLBlock",
  "CommentBlock",
  "ProcessingInstructionBlock",
]);

/** Inline nodes whose content is never prose. */
export const VERBATIM_INLINE = new Set([
  "InlineCode",
  "InlineMath",
  "JsxTag",
  "JsxExpression",
  "HTMLTag",
  "Autolink",
  "URL",
  "Comment",
]);
