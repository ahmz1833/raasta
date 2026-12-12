// Fixture manifest for the Raasta QA workbench and test suites.
// Plain TS with no imports so Node, Vitest and Vite can all load it.
// Each `id` matches a file `fixtures/<id>.mdx`.

export interface FixtureMeta {
  id: string;
  title: string;
  description: string;
  tags: string[];
  expectsErrors: boolean;
  /** File format: `.mdx` files parse as MDX, `.md` files as plain Markdown (`format: "md"`). */
  format: "mdx" | "md";
}

export const fixtures: FixtureMeta[] = [
  {
    id: "bidi-basics",
    title: "BiDi basics",
    description:
      "Persian prose mixed with English words, inline code, Persian and Latin digits, parentheses, URLs, guillemets, Persian punctuation, and lines/headings that start with LTR text.",
    tags: ["bidi", "links", "numbers"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "zwnj-emphasis",
    title: "ZWNJ next to emphasis",
    description:
      "Bold, italic, strikethrough, links and inline code adjacent to ZWNJ (U+200C), guillemets and Persian punctuation; CommonMark flanking edge cases.",
    tags: ["zwnj", "emphasis", "bidi"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "math-heavy",
    title: "Math heavy",
    description:
      "Inline and display math inside Persian sentences: aligned environments, matrices, cases, sums/integrals, math at line edges and inside list items.",
    tags: ["math", "bidi", "lists"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "tables-mixed",
    title: "Mixed-direction tables",
    description:
      "GFM tables with all alignments, RTL/LTR/mixed cells, inline code and math in cells, empty cells, escaped pipes, a 10-column table and an English-first-column table.",
    tags: ["tables", "bidi", "math", "code"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "code-blocks",
    title: "Code blocks",
    description:
      "Fenced code in js/ts/jsx/python/bash/json and no language, with Persian comments and strings; 4-backtick fence containing a 3-backtick fence, tilde fences, an indented block (disabled in MDX) and fence meta.",
    tags: ["code", "bidi"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "mermaid-diagrams",
    title: "Mermaid diagrams",
    description:
      "Fenced mermaid blocks (a bilingual Persian/English flowchart and a sequenceDiagram) interleaved with mixed Persian and MDX prose.",
    tags: ["mermaid", "diagrams", "bidi"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "jsx-components",
    title: "Registered JSX components",
    description:
      "Alert, Video, Tabs/Tab, Figure and Badge with Persian string props, nested components, markdown children and inline badges inside Persian paragraphs, lists, quotes and tables.",
    tags: ["jsx", "components"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "raw-html",
    title: "Raw HTML as JSX",
    description:
      "Allowed lowercase HTML written as MDX JSX: details/summary, sup/sub, kbd, mark, br, abbr, ins/del, bdi/bdo, dir attributes, dl, ruby, figure and a raw table.",
    tags: ["html", "jsx", "bidi"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "broken-jsx",
    title: "Broken MDX",
    description:
      "Intentionally invalid MDX: an import statement, a stray `{` in prose and an unclosed <Alert>, interleaved with valid Persian paragraphs. Content must be preserved.",
    tags: ["errors", "jsx"],
    expectsErrors: true,
    format: "mdx",
  },
  {
    id: "xss-vectors",
    title: "XSS vectors (no expressions)",
    description:
      "Syntactically valid MDX (no expressions; parses to a tree and must render) full of payloads that try to set window.__xss = true: on* attributes, script tags, javascript:/vbscript:/data: URLs in HTML and markdown links, entity/tab obfuscation, iframes, forms, styles, mXSS and malicious props on registered components. The pipeline reports unsafe-url error diagnostics, hence expectsErrors.",
    tags: ["security", "html", "jsx", "errors"],
    expectsErrors: true,
    format: "mdx",
  },
  {
    id: "xss-expressions",
    title: "XSS vectors (expressions & ESM)",
    description:
      "Expression- and ESM-based payloads that try to set window.__xss = true: export/import, flow and inline expressions, attribute expressions, spread attributes and dangerouslySetInnerHTML. Must be preserved but never executed.",
    tags: ["security", "errors", "jsx"],
    expectsErrors: true,
    format: "mdx",
  },
  {
    id: "callouts",
    title: "Obsidian callouts",
    description:
      "Callout types (note, tip, warning, danger, info, quote), custom titles, folded (-) and open (+) callouts, nesting, callouts containing lists, code, math and tables, plus plain blockquotes and near-miss syntax.",
    tags: ["callouts", "lists", "code"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "lists-tasks",
    title: "Lists and task lists",
    description:
      "Three-level bullet lists, ordered lists (including start=3 and paren markers), nested task lists, multi-paragraph items, items starting with English words or digits, items containing code.",
    tags: ["lists", "bidi", "code"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "frontmatter",
    title: "YAML frontmatter",
    description:
      "YAML frontmatter with Persian values, a quoted string containing a colon, tag lists, flow sequences, nested objects and a block scalar, followed by a short body with a thematic break.",
    tags: ["frontmatter"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "long-article",
    title: "Long article (generated)",
    description:
      "~2,450-line Persian technical article generated deterministically by fixtures/scripts/gen-long.mjs, mixing headings, paragraphs, lists, tables, code, math, callouts and components. For performance testing.",
    tags: ["perf", "bidi", "zwnj", "math", "tables", "code", "callouts", "jsx"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "kitchen-sink",
    title: "Kitchen sink",
    description:
      "One valid document exercising everything: frontmatter, BiDi prose, ZWNJ emphasis, footnotes, math, tables, code fences, lists, tasks, callouts, components and raw HTML.",
    tags: ["bidi", "zwnj", "math", "tables", "code", "jsx", "html", "callouts", "lists", "frontmatter"],
    expectsErrors: false,
    format: "mdx",
  },
  {
    id: "readme-md",
    title: "README (plain .md)",
    description:
      "README-style plain Markdown: badges, install/usage code fences, feature list with tasks, an options table with escaped pipes, ordered steps, a blockquote and a rule.",
    tags: ["md", "bidi", "code", "tables", "lists"],
    expectsErrors: false,
    format: "md",
  },
  {
    id: "md-literals",
    title: "Literal braces and < (plain .md)",
    description:
      "Plain Markdown full of `{braces}`, `{{templates}}`, `a < b`, `<3` and angle-bracket autolinks — all ordinary text in .md but syntax errors in MDX. Must produce no diagnostics in md mode.",
    tags: ["md", "escaping"],
    expectsErrors: false,
    format: "md",
  },
  {
    id: "md-html-blocks",
    title: "Raw HTML blocks (plain .md)",
    description:
      "HTML comments (block, multi-line and inline), <details>, an unclosed-style <img>, <br>, <table> and a dir=ltr paragraph — CommonMark HTML blocks that MDX rejects.",
    tags: ["md", "html"],
    expectsErrors: false,
    format: "md",
  },
];

export const fixtureIds: string[] = fixtures.map((f) => f.id);
