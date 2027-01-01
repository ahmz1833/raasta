import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MERMAID_STYLES } from "@raasta/editor";
import { describe, expect, it } from "vitest";
import {
  diffViewSettings,
  initialEditorPreferences,
  parseViewSettings,
  PREVIEW_SETTINGS,
  resolveNormalizePersian,
  sourceFontValue,
  VIEW_SETTINGS,
} from "../src/shared/view-settings.js";

const appDir = join(import.meta.dirname, "..");
const readJson = <T>(file: string): T => JSON.parse(readFileSync(join(appDir, file), "utf8")) as T;

const defaults = () => parseViewSettings(() => undefined);

describe("view settings", () => {
  it("parses defaults and ignores invalid values from settings.json", () => {
    expect(defaults()).toEqual({
      outlineLayout: "auto",
      visualOutline: false,
      mermaidStyle: "default",
      zoom: 1,
      lineSpacing: 0.8,
      fontFamily: "",
      sourceFontFamily: "",
      codeFontFamily: "",
      lineNumberPosition: "auto",
      justifyParagraphs: false,
      sourceWordWrap: true,
      sourceLineNumbers: true,
      sourceActiveLine: true,
      sourceMonospace: true,
      showInvisibles: false,
      smartPairs: true,
      inputRules: true,
      scrollSync: true,
      spellcheck: false,
      normalizePersianOnPaste: "auto",
      pasteDigits: "keep",
    });

    const malformed: Record<string, unknown> = {
      zoom: "120",
      mermaidStyle: "unknown",
      lineSpacing: null,
      fontFamily: 42,
      sourceFontFamily: false,
      codeFontFamily: {},
      lineNumberPosition: "top",
      justifyParagraphs: "yes",
      wordWrap: 0,
      lineNumbers: "no",
      highlightActiveLine: null,
      sourceMonospace: 1,
      showInvisibles: "true",
      smartPairs: "",
      inputRules: [],
      scrollSync: "false",
      spellcheck: 1,
      normalizePersianOnPaste: "sometimes",
      pasteDigits: "arabic",
    };
    expect(parseViewSettings((name) => malformed[name])).toEqual(defaults());
  });

  it("reads trimmed fonts, booleans and enums", () => {
    const values: Record<string, unknown> = {
      "wysiwyg.showOutline": true,
      zoom: 130,
      mermaidStyle: "neo",
      lineSpacing: 1.2,
      fontFamily: "  Georgia  ",
      sourceFontFamily: " Verdana ",
      codeFontFamily: " Courier ",
      lineNumberPosition: "right",
      justifyParagraphs: true,
      wordWrap: false,
      lineNumbers: false,
      highlightActiveLine: false,
      sourceMonospace: false,
      showInvisibles: true,
      smartPairs: false,
      inputRules: false,
      scrollSync: false,
      spellcheck: true,
      normalizePersianOnPaste: "on",
      pasteDigits: "persian",
    };
    expect(parseViewSettings((name) => values[name])).toEqual({
      outlineLayout: "auto",
      visualOutline: true,
      mermaidStyle: "neo",
      zoom: 1.3,
      lineSpacing: 1.2,
      fontFamily: "Georgia",
      sourceFontFamily: "Verdana",
      codeFontFamily: "Courier",
      lineNumberPosition: "right",
      justifyParagraphs: true,
      sourceWordWrap: false,
      sourceLineNumbers: false,
      sourceActiveLine: false,
      sourceMonospace: false,
      showInvisibles: true,
      smartPairs: false,
      inputRules: false,
      scrollSync: false,
      spellcheck: true,
      normalizePersianOnPaste: "on",
      pasteDigits: "persian",
    });
  });

  it("builds the Markdown source font override with codeFontFamily fallback", () => {
    expect(sourceFontValue("", "")).toBe("");
    expect(sourceFontValue("", "Courier")).toBe("");
    expect(sourceFontValue("Verdana", "")).toBe("Verdana");
    expect(sourceFontValue("Verdana", "Courier")).toBe("Verdana, Courier");
    expect(sourceFontValue("Verdana, ", "Courier")).toBe("Verdana, Courier");
  });

  it("resolves Persian paste normalization against the interface locale", () => {
    expect(resolveNormalizePersian("auto", "en")).toBe(false);
    expect(resolveNormalizePersian("auto", "fa")).toBe(true);
    expect(resolveNormalizePersian("on", "en")).toBe(true);
    expect(resolveNormalizePersian("off", "fa")).toBe(false);

    const prefs = initialEditorPreferences(defaults(), "fa");
    expect(prefs.features.normalizePersianOnPaste).toBe(true);
    expect(prefs.layout.lineSpacing).toBe(0.8);
  });

  it("emits only changed settings so local toolbar choices survive unrelated updates", () => {
    const base = defaults();
    const next = { ...base, justifyParagraphs: true, fontFamily: "Georgia" };
    const patch = diffViewSettings(base, next, {}, "en");

    expect(patch).toEqual({
      viewLayout: { fontFamily: "Georgia" },
      lineNumberPosition: undefined,
      features: { justifyParagraphs: true },
      sourceFontChanged: false,
    });
    expect("sourceWordWrap" in patch.features).toBe(false);
    expect("sourceLineNumbers" in patch.features).toBe(false);
    expect("sourceActiveLine" in patch.features).toBe(false);
    expect("sourceMonospace" in patch.features).toBe(false);
    expect("showInvisibles" in patch.features).toBe(false);
  });

  it("tracks live changes and resets of fonts, source toggles and pending toolbar saves", () => {
    const base = { ...defaults(), sourceFontFamily: "Verdana", codeFontFamily: "Courier", sourceWordWrap: false };

    expect(diffViewSettings(base, { ...base, sourceFontFamily: "" }, {}, "en")).toEqual({
      viewLayout: {},
      lineNumberPosition: undefined,
      features: {},
      sourceFontChanged: true,
    });

    expect(diffViewSettings(base, { ...base, codeFontFamily: "" }, {}, "en")).toEqual({
      viewLayout: { codeFontFamily: "" },
      lineNumberPosition: undefined,
      features: {},
      sourceFontChanged: true,
    });

    expect(diffViewSettings(base, { ...base, sourceWordWrap: true, normalizePersianOnPaste: "on" }, {}, "en")).toEqual({
      viewLayout: {},
      lineNumberPosition: undefined,
      features: { sourceWordWrap: true, normalizePersianOnPaste: true },
      sourceFontChanged: false,
    });

    // Unsaved toolbar layout changes must not be overwritten before settings.json settles.
    expect(
      diffViewSettings(
        base,
        { ...base, zoom: 1.4, lineSpacing: 1.2, lineNumberPosition: "left" },
        { zoom: 1.1, lineNumberPosition: "right" },
        "en",
      ),
    ).toEqual({
      viewLayout: { lineSpacing: 1.2 },
      lineNumberPosition: undefined,
      features: {},
      sourceFontChanged: false,
    });
  });

  it("keeps package.json settings, defaults and both nls dictionaries in sync", () => {
    const pkg = readJson<{
      contributes: {
        commands: Array<{ title: string }>;
        configuration: {
          properties: Record<string, { default: unknown; description?: string; enumDescriptions?: string[] }>;
        };
      };
    }>("package.json");
    const en = readJson<Record<string, string>>("package.nls.json");
    const fa = readJson<Record<string, string>>("package.nls.fa.json");

    expect(Object.keys(fa).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) expect(value.trim(), `en:${key}`).not.toBe("");
    for (const [key, value] of Object.entries(fa)) expect(value.trim(), `fa:${key}`).not.toBe("");

    const placeholders = [
      ...pkg.contributes.commands.map((c) => c.title),
      ...Object.values(pkg.contributes.configuration.properties).flatMap((p) => [
        ...(p.description ? [p.description] : []),
        ...(p.enumDescriptions ?? []),
      ]),
    ].filter((text) => text.startsWith("%") && text.endsWith("%"));

    for (const token of placeholders) {
      const key = token.slice(1, -1);
      expect(key in en, `missing ${key} in package.nls.json`).toBe(true);
      expect(key in fa, `missing ${key} in package.nls.fa.json`).toBe(true);
    }

    const nonView = new Set([
      "startMode",
      "interfaceLanguage",
      "preview.showOutline",
      "diffLayout",
      "diffCollapseUnchanged",
      "diffContext",
    ]);
    const declared = Object.keys(pkg.contributes.configuration.properties)
      .map((key) => key.replace(/^raasta\./, ""))
      .filter((name) => !nonView.has(name))
      .sort();
    expect([...VIEW_SETTINGS].sort()).toEqual(declared);
    for (const name of PREVIEW_SETTINGS) expect(VIEW_SETTINGS).toContain(name);

    expect(pkg.contributes.configuration.properties["raasta.mermaidStyle"]).toMatchObject({ enum: MERMAID_STYLES });
    for (const style of MERMAID_STYLES) {
      expect(parseViewSettings((name) => (name === "mermaidStyle" ? style : undefined)).mermaidStyle).toBe(style);
    }
    const fromManifest = parseViewSettings(
      (name) => pkg.contributes.configuration.properties[`raasta.${name}`]?.default,
    );
    expect(fromManifest).toEqual(defaults());
  });
});
