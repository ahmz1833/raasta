export interface TokenRule {
  scope?: string | string[];
  settings?: { foreground?: string };
}

/** Raasta's code colors and the TextMate scope each one stands for. */
const SCOPES: Record<string, string[]> = {
  "--rst-syntax-keyword": ["keyword.control", "storage.type"],
  "--rst-syntax-string": ["string.quoted.double"],
  "--rst-syntax-number": ["constant.numeric"],
  "--rst-syntax-operator": ["keyword.operator"],
  "--rst-syntax-variable": ["variable.other.readwrite", "variable.other", "variable"],
  "--rst-syntax-punctuation": ["punctuation.separator", "punctuation"],
  "--rst-syntax-regexp": ["string.regexp", "constant.character.escape"],
  "--rst-syntax-comment": ["comment.line"],
  "--rst-syntax-function": ["entity.name.function"],
  "--rst-syntax-type": ["entity.name.type", "support.type", "entity.name.class"],
  "--rst-syntax-property": ["variable.other.property", "variable.other", "variable"],
  "--rst-attr-fg": ["entity.other.attribute-name"],
  "--rst-math-fg": ["constant.language", "constant.numeric"],
  "--rst-expr-fg": ["punctuation.section.embedded", "keyword.control"],
};

/** The most specific rule wins, and the later of equals. Rules that depend on parent scopes are left out. */
function colorOf(scope: string, rules: TokenRule[]): string | null {
  let color: string | null = null;
  let best = 0;
  for (const { scope: selectors, settings } of rules) {
    // The values end up in a style attribute, so nothing but a color passes.
    if (!settings?.foreground || !/^#[\da-f]{3,8}$/i.test(settings.foreground)) continue;
    for (const selector of (Array.isArray(selectors) ? selectors : [selectors ?? ""]).flatMap((s) => s.split(","))) {
      const name = selector.trim();
      if (!name || name.length < best || (scope !== name && !scope.startsWith(`${name}.`))) continue;
      best = name.length;
      color = settings.foreground;
    }
  }
  return color;
}

/** As in VS Code, code that the theme does not color has the editor's text color. */
export function syntaxColors(rules: TokenRule[]): Record<string, string> {
  if (!rules.length) return {};
  return Object.fromEntries(
    Object.entries(SCOPES).map(([name, scopes]) => [
      name,
      scopes.map((scope) => colorOf(scope, rules)).find((color) => color !== null) ?? "var(--vscode-editor-foreground)",
    ]),
  );
}

/** Theme files are JSON with comments and trailing commas. */
export function parseJsonc(text: string): unknown {
  const strings = /"(?:\\.|[^"\\])*"/.source;
  const plain = text
    .replace(/^\uFEFF/, "")
    .replace(new RegExp(`(${strings})|//[^\\n]*|/\\*[^]*?\\*/`, "g"), (_, string?: string) => string ?? "")
    .replace(new RegExp(`(${strings})|,(?=\\s*[}\\]])`, "g"), (_, string?: string) => string ?? "");
  return JSON.parse(plain);
}
