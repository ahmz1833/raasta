import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript, javascriptLanguage } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { php } from "@codemirror/lang-php";
import { python } from "@codemirror/lang-python";
import { LanguageSupport, StreamLanguage, type StreamParser } from "@codemirror/language";
import { c, cpp, csharp, java, kotlin, scala } from "@codemirror/legacy-modes/mode/clike";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { go } from "@codemirror/legacy-modes/mode/go";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { classHighlighter, highlightTree, tagHighlighter, tags, type Highlighter } from "@lezer/highlight";

const stream = (parser: StreamParser<unknown>) => () => new LanguageSupport(StreamLanguage.define(parser));

const languages = {
  js: () => javascript(),
  ts: () => javascript({ typescript: true }),
  jsx: () => javascript({ jsx: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  json,
  jsonc: () => new LanguageSupport(javascriptLanguage.configure({ top: "SingleExpression" })),
  html,
  css,
  md: () => markdown({ codeLanguages: (info) => fenceLanguage(info)?.language ?? null }),
  bash: stream(shell),
  powershell: stream(powerShell),
  dockerfile: stream(dockerFile),
  python,
  go: stream(go),
  rust: stream(rust),
  java: stream(java),
  kotlin: stream(kotlin),
  scala: stream(scala),
  swift: stream(swift),
  c: stream(c),
  cpp: stream(cpp),
  csharp: stream(csharp),
  php: () => php({ plain: true }),
  ruby: stream(ruby),
  sql: stream(standardSQL),
  yaml: stream(yaml),
  toml: stream(toml),
  ini: stream(properties),
  diff: stream(diff),
};

type LanguageId = keyof typeof languages;
const aliases = new Map<string, LanguageId>([
  ["javascript", "js"],
  ["mjs", "js"],
  ["cjs", "js"],
  ["json5", "jsonc"],
  ["typescript", "ts"],
  ["mts", "ts"],
  ["cts", "ts"],
  ["htm", "html"],
  ["xml", "html"],
  ["svg", "html"],
  ["vue", "html"],
  ["markdown", "md"],
  ["mdx", "md"],
  ["ps1", "powershell"],
  ["pwsh", "powershell"],
  ["docker", "dockerfile"],
  ["kt", "kotlin"],
  ["kts", "kotlin"],
  ["properties", "ini"],
  ["shellscript", "bash"],
  ["sh", "bash"],
  ["shell", "bash"],
  ["zsh", "bash"],
  ["py", "python"],
  ["python3", "python"],
  ["py3", "python"],
  ["golang", "go"],
  ["rs", "rust"],
  ["c++", "cpp"],
  ["c#", "csharp"],
  ["cs", "csharp"],
  ["rb", "ruby"],
  ["yml", "yaml"],
  ["patch", "diff"],
]);
const cache = new Map<LanguageId, LanguageSupport>();

export const FENCE_LANGUAGES = [...Object.keys(languages), "sh", "markdown", "mdx", "text"];

export function fenceName(info: string): string {
  return info.trim().split(/[\s{]/, 1)[0]!;
}

export function fenceLanguage(info: string): LanguageSupport | null {
  const name = fenceName(info).toLowerCase();
  const id = aliases.get(name) ?? (Object.hasOwn(languages, name) ? (name as LanguageId) : null);
  if (!id) return null;
  let support = cache.get(id);
  if (!support) {
    support = languages[id]();
    cache.set(id, support);
  }
  return support;
}

const semanticTokens = tagHighlighter([
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "tok-function" },
  { tag: tags.null, class: "tok-null" },
  { tag: tags.regexp, class: "tok-regexp" },
  { tag: tags.escape, class: "tok-escape" },
]);

export const codeHighlighter: Highlighter = {
  style: (tags) => semanticTokens.style(tags) ?? classHighlighter.style(tags),
};

// Limit synchronous preview work on large pasted files. Editors parse the visible region incrementally.
export function highlightFence(
  info: string,
  text: string,
  emit: (from: number, to: number, classes: string) => void,
): void {
  if (text.length > 100_000) return;
  const language = fenceLanguage(info)?.language;
  if (language) highlightTree(language.parser.parse(text), codeHighlighter, emit);
}

const palette = {
  keyword: ["#b6233b", "#ff8794"],
  string: ["#0a4786", "#a5d6ff"],
  number: ["#0756ab", "#79c0ff"],
  comment: ["#586474", "#afbac7"],
  function: ["#6639ba", "#d2a8ff"],
  type: ["#116329", "#7ee787"],
  property: ["#953800", "#ffad75"],
  operator: ["#88418c", "#e4a5ea"],
  variable: ["#24566b", "#9cdcfe"],
  punctuation: ["#535e6b", "#b8c2ce"],
  regexp: ["#9b285e", "#ff9ec9"],
} as const;

export function syntaxColor(token: keyof typeof palette): string {
  const [light, dark] = palette[token];
  return `var(--rst-syntax-${token}, light-dark(${light}, ${dark}))`;
}

export function codeTokenCss(scope: string): string {
  return `
${scope} :is(.tok-variableName, .tok-namespace) { color: ${syntaxColor("variable")}; }
${scope} .tok-operator { color: ${syntaxColor("operator")}; }
${scope} :is(.tok-meta, .tok-punctuation, .tok-labelName) { color: ${syntaxColor("punctuation")}; }
${scope} :is(.tok-regexp, .tok-escape) { color: ${syntaxColor("regexp")}; }
${scope} .tok-keyword { color: ${syntaxColor("keyword")}; }
${scope} :is(.tok-string, .tok-string2) { color: ${syntaxColor("string")}; }
${scope} :is(.tok-number, .tok-bool, .tok-atom, .tok-null, .tok-literal) { color: ${syntaxColor("number")}; }
${scope} .tok-comment { color: ${syntaxColor("comment")}; font-style: italic; }
${scope} :is(.tok-function, .tok-definition, .tok-variableName2, .tok-macroName) { color: ${syntaxColor("function")}; }
${scope} :is(.tok-typeName, .tok-className, .tok-tagName, .tok-inserted) { color: ${syntaxColor("type")}; }
${scope} :is(.tok-propertyName, .tok-attributeName) { color: ${syntaxColor("property")}; }
${scope} .tok-heading { font-weight: 700; }
${scope} .tok-emphasis { font-style: italic; }
${scope} .tok-strong { font-weight: 700; }
${scope} :is(.tok-link, .tok-url) { text-decoration: underline; }
${scope} :is(.tok-invalid, .tok-deleted) { color: var(--rst-danger, ${syntaxColor("keyword")}); }`;
}
