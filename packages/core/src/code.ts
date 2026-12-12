import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { php } from "@codemirror/lang-php";
import { python } from "@codemirror/lang-python";
import { LanguageSupport, StreamLanguage, type StreamParser } from "@codemirror/language";
import { c, cpp, csharp, java } from "@codemirror/legacy-modes/mode/clike";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { go } from "@codemirror/legacy-modes/mode/go";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { classHighlighter, highlightTree } from "@lezer/highlight";

const stream = (parser: StreamParser<unknown>) => () => new LanguageSupport(StreamLanguage.define(parser));

const languages = {
  js: () => javascript(),
  ts: () => javascript({ typescript: true }),
  jsx: () => javascript({ jsx: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  json,
  html,
  css,
  md: () => markdown(),
  bash: stream(shell),
  python,
  go: stream(go),
  rust: stream(rust),
  java: stream(java),
  c: stream(c),
  cpp: stream(cpp),
  csharp: stream(csharp),
  php: () => php({ plain: true }),
  ruby: stream(ruby),
  sql: stream(standardSQL),
  yaml: stream(yaml),
  toml: stream(toml),
  diff: stream(diff),
};

type LanguageId = keyof typeof languages;
const aliases = new Map<string, LanguageId>([
  ["javascript", "js"],
  ["mjs", "js"],
  ["cjs", "js"],
  ["json5", "js"],
  ["typescript", "ts"],
  ["mts", "ts"],
  ["cts", "ts"],
  ["htm", "html"],
  ["xml", "html"],
  ["svg", "html"],
  ["vue", "html"],
  ["markdown", "md"],
  ["mdx", "md"],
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

export function fenceLanguage(info: string): LanguageSupport | null {
  const name = info.trim().split(/[\s{]/, 1)[0]!.toLowerCase();
  const id = aliases.get(name) ?? (Object.hasOwn(languages, name) ? (name as LanguageId) : null);
  if (!id) return null;
  let support = cache.get(id);
  if (!support) {
    support = languages[id]();
    cache.set(id, support);
  }
  return support;
}

// Limit synchronous preview work on large pasted files. Editors parse the visible region incrementally.
export function highlightFence(
  info: string,
  text: string,
  emit: (from: number, to: number, classes: string) => void,
): void {
  if (text.length > 100_000) return;
  const language = fenceLanguage(info)?.language;
  if (language) highlightTree(language.parser.parse(text), classHighlighter, emit);
}

const palette = {
  keyword: ["#b6233b", "#ff8794"],
  string: ["#0a4786", "#a5d6ff"],
  number: ["#0756ab", "#79c0ff"],
  comment: ["#586474", "#afbac7"],
  function: ["#6639ba", "#d2a8ff"],
  type: ["#116329", "#7ee787"],
  property: ["#953800", "#ffad75"],
} as const;

export function syntaxColor(token: keyof typeof palette): string {
  const [light, dark] = palette[token];
  return `var(--rst-syntax-${token}, light-dark(${light}, ${dark}))`;
}

export function codeTokenCss(scope: string): string {
  return `
${scope} .tok-keyword { color: ${syntaxColor("keyword")}; }
${scope} :is(.tok-string, .tok-string2) { color: ${syntaxColor("string")}; }
${scope} :is(.tok-number, .tok-bool, .tok-atom) { color: ${syntaxColor("number")}; }
${scope} .tok-comment { color: ${syntaxColor("comment")}; font-style: italic; }
${scope} :is(.tok-definition, .tok-variableName2) { color: ${syntaxColor("function")}; }
${scope} :is(.tok-typeName, .tok-className, .tok-tagName, .tok-inserted) { color: ${syntaxColor("type")}; }
${scope} :is(.tok-propertyName, .tok-attributeName) { color: ${syntaxColor("property")}; }
${scope} .tok-heading { font-weight: 700; }
${scope} .tok-emphasis { font-style: italic; }
${scope} .tok-strong { font-weight: 700; }
${scope} :is(.tok-link, .tok-url) { text-decoration: underline; }
${scope} :is(.tok-invalid, .tok-deleted) { color: var(--rst-danger, ${syntaxColor("keyword")}); }`;
}
