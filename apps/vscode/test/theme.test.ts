import { describe, expect, it } from "vitest";
import { parseWebviewMessage } from "../src/shared/protocol.js";
import { parseJsonc, syntaxColors } from "../src/shared/syntax-colors.js";

describe("appearance", () => {
  it("reads comments and trailing commas, and leaves strings alone", () => {
    expect(parseJsonc('\uFEFF{ // note\n "a": "x // y, ]", /* b */ "c": [1, 2, /* d */ ], }')).toEqual({
      a: "x // y, ]",
      c: [1, 2],
    });
  });

  it("prefers the most specific rule, then the later one", () => {
    const colors = syntaxColors([
      { scope: "keyword.control", settings: { foreground: "#111111" } },
      { scope: "keyword", settings: { foreground: "#222222" } },
      { scope: ["comment", "string, constant.numeric"], settings: { foreground: "#333333" } },
      { scope: "string", settings: { foreground: "#444444" } },
    ]);
    expect(colors).toMatchObject({
      "--rst-syntax-keyword": "#111111",
      "--rst-syntax-comment": "#333333",
      "--rst-syntax-number": "#333333",
      "--rst-syntax-string": "#444444",
      "--rst-syntax-function": "var(--vscode-editor-foreground)",
    });
  });

  it("ignores look-alike scopes, parent selectors and values that are not colors", () => {
    const colors = syntaxColors([
      { scope: "comment", settings: { foreground: "#123" } },
      { scope: ["key", "source.ts keyword"], settings: { foreground: "#456" } },
      { scope: "string", settings: { foreground: "red; background: url(//x)" } },
    ]);
    expect(colors["--rst-syntax-keyword"]).toBe("var(--vscode-editor-foreground)");
    expect(colors["--rst-syntax-string"]).toBe("var(--vscode-editor-foreground)");
  });

  it("keeps Raasta's colors for a theme without rules", () => expect(syntaxColors([])).toEqual({}));

  it("keeps only valid view changes", () => {
    const parse = (change: unknown) => parseWebviewMessage({ type: "view", change });
    expect(parse({ zoom: 1.2, lineSpacing: 9, fontFamily: "x" })).toEqual({ type: "view", change: { zoom: 1.2 } });
    expect(parse({ lineNumberPosition: "left" })).toEqual({ type: "view", change: { lineNumberPosition: "left" } });
    for (const bad of [null, {}, { zoom: "2" }, { zoom: NaN }, { lineNumberPosition: "top" }])
      expect(parse(bad)).toBeNull();
  });

  it("checks the theme message", () => {
    expect(parseWebviewMessage({ type: "theme", id: "Dark+", x: 1 })).toEqual({ type: "theme", id: "Dark+" });
    expect(parseWebviewMessage({ type: "theme", id: 1 })).toBeNull();
  });
});
