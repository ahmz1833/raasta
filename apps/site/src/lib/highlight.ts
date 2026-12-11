/** A deliberately small highlighter for the handful of snippet languages on the site. */
export type Lang = "ts" | "tsx" | "html" | "bash" | "css";

const KEYWORDS =
  /^(?:import|from|export|const|let|var|function|return|async|await|new|type|interface|extends|if|else|for|of|in|true|false|null|undefined|default|class|this|as|void)$/;

type Rule = [RegExp, string | ((m: string) => string)];

const TS_RULES: Rule[] = [
  [/^\/\/[^\n]*|^\/\*[\s\S]*?\*\//, "com"],
  [/^`(?:\\.|[^`\\])*`|^"(?:\\.|[^"\\\n])*"|^'(?:\\.|[^'\\\n])*'/, "str"],
  [/^<\/?[A-Za-z][\w.-]*|^\/?>/, "tag"],
  [/^\d+(?:\.\d+)?/, "num"],
  [/^[A-Za-z_$][\w$]*(?=\s*\()/, (m) => (KEYWORDS.test(m) ? "kw" : "fn")],
  [/^[A-Z][\w$]*/, "type"],
  [/^[A-Za-z_$][\w$-]*(?==)/, "attr"],
  [/^[A-Za-z_$][\w$]*/, (m) => (KEYWORDS.test(m) ? "kw" : "")],
  [/^[{}()[\];,.:=<>+\-*/!?&|]+/, "punc"],
  [/^\s+/, ""],
  [/^./, ""],
];

const HTML_RULES: Rule[] = [
  [/^<!--[\s\S]*?-->/, "com"],
  [/^<\/?[A-Za-z][\w-]*/, "tag"],
  [/^\/?>/, "tag"],
  [/^"[^"]*"/, "str"],
  [/^[A-Za-z-:@]+(?==)/, "attr"],
  [/^[^<"=>/]+|^./, ""],
];

const BASH_RULES: Rule[] = [
  [/^#[^\n]*/, "com"],
  [/^(?:npm|pnpm|yarn|bun|npx)\b/, "fn"],
  [/^(?:install|add|i)\b/, "kw"],
  [/^@?[\w./-]+/, ""],
  [/^\s+|^./, ""],
];

const CSS_RULES: Rule[] = [
  [/^\/\*[\s\S]*?\*\//, "com"],
  [/^--[\w-]+/, "attr"],
  [/^[.#]?[A-Za-z][\w-]*(?=\s*\{)/, "tag"],
  [/^#[0-9a-fA-F]{3,8}\b|^\d+(?:\.\d+)?(?:px|rem|em|%)?/, "num"],
  [/^"[^"]*"/, "str"],
  [/^[{}():;,]/, "punc"],
  [/^[A-Za-z-]+/, ""],
  [/^\s+|^./, ""],
];

const RULES: Record<Lang, Rule[]> = { ts: TS_RULES, tsx: TS_RULES, html: HTML_RULES, bash: BASH_RULES, css: CSS_RULES };

export function highlight(code: string, lang: Lang): DocumentFragment {
  const frag = document.createDocumentFragment();
  const rules = RULES[lang];
  let rest = code;
  let pending = "";
  const flush = () => {
    if (pending) frag.append(pending);
    pending = "";
  };
  while (rest) {
    let matched = false;
    for (const [re, kind] of rules) {
      const m = re.exec(rest);
      if (!m || !m[0]) continue;
      const cls = typeof kind === "function" ? kind(m[0]) : kind;
      if (cls) {
        flush();
        const span = document.createElement("span");
        span.className = `tok-${cls}`;
        span.textContent = m[0];
        frag.append(span);
      } else pending += m[0];
      rest = rest.slice(m[0].length);
      matched = true;
      break;
    }
    if (!matched) {
      pending += rest[0];
      rest = rest.slice(1);
    }
  }
  flush();
  return frag;
}
