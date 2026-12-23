import * as vscode from "vscode";
import { parseJsonc, syntaxColors, type TokenRule } from "../shared/syntax-colors.js";

interface ThemeFile {
  include?: unknown;
  tokenColors?: unknown;
}

/**
 * VS Code gives webviews the colors of its interface but not those of code, so they come from
 * the theme's own file. Empty when there is none to read, and Raasta's colors stay.
 */
export async function loadSyntaxColors(themeId: string): Promise<Record<string, string>> {
  for (const extension of vscode.extensions.all) {
    const themes: unknown = extension.packageJSON?.contributes?.themes;
    if (!Array.isArray(themes)) continue;
    const theme = themes.find((t) => (t?.id ?? t?.label) === themeId);
    if (typeof theme?.path !== "string") continue;
    try {
      return syntaxColors(await readRules(vscode.Uri.joinPath(extension.extensionUri, theme.path)));
    } catch {
      return {};
    }
  }
  return {};
}

async function readRules(file: vscode.Uri, depth = 0): Promise<TokenRule[]> {
  // Old themes in the plist format are not worth a parser.
  if (depth > 8 || !/\.jsonc?$/i.test(file.path)) return [];
  const theme = parseJsonc(new TextDecoder().decode(await vscode.workspace.fs.readFile(file))) as ThemeFile;
  const relative = (path: string) => vscode.Uri.joinPath(file, "..", path);
  const base = typeof theme.include === "string" ? await readRules(relative(theme.include), depth + 1) : [];
  if (typeof theme.tokenColors === "string")
    return [...base, ...(await readRules(relative(theme.tokenColors), depth + 1))];
  return Array.isArray(theme.tokenColors) ? [...base, ...(theme.tokenColors as TokenRule[])] : base;
}
