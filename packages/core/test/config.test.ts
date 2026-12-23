import { describe, expect, it } from "vitest";
import { createComponentRegistry, createPipeline, pipelineOptionsFrom, resolveOptions, resolvePreset } from "../src/index.js";

describe("resolveOptions", () => {
  it("defaults to the English CMS layout with automatic line numbers", () => {
    const o = resolveOptions();
    expect(o.presetName).toBe("cms");
    expect(o.locale).toBe("en");
    expect(o.contentLanguage).toBe("en");
    expect(o.dir).toBe("ltr");
    expect(o.uiDir).toBe("ltr");
    expect(o.layout.lineNumberPosition).toBe("auto");
    expect(o.features.normalizePersianOnPaste).toBe(false);
    expect(o.mode).toBe("wysiwyg");
    expect(o.chrome.modeSwitcher).toEqual(["wysiwyg", "source", "split"]);
    expect(o.chrome.statusBar).toMatchObject({ wordCount: true, diagnostics: true });
  });

  it("applies overrides after the preset", () => {
    const o = resolveOptions({ preset: "compact", features: { math: false }, locale: "en", layout: { minHeight: "3rem" } });
    expect(o.features.modes).toEqual(["wysiwyg"]);
    expect(o.features.customJsx).toBe(false);
    expect(o.features.math).toBe(false);
    expect(o.dir).toBe("ltr");
    expect(o.layout.minHeight).toBe("3rem");
    expect(o.chrome.modeSwitcher).toBe(false);
  });

  it("filters toolbar items whose features are off and compacts separators", () => {
    const o = resolveOptions({ features: { gfmTables: false, math: false, callouts: false, customJsx: false } });
    const tb = o.chrome.toolbar as string[];
    for (const id of ["table", "mathBlock", "callout", "component"]) expect(tb).not.toContain(id);
    expect(tb[0]).not.toBe("|");
    expect(tb[tb.length - 1]).not.toBe("|");
    expect(tb.join(",")).not.toContain("|,|");
  });

  it("falls back to an allowed mode", () => {
    expect(resolveOptions({ preset: "source-only", mode: "wysiwyg" }).mode).toBe("source");
    expect(resolveOptions({ features: { modes: [] } }).features.modes).toEqual(["wysiwyg"]);
  });

  it("supports custom presets extending built-ins", () => {
    const layers = resolvePreset({ name: "mine", extends: "obsidian", chrome: { statusBar: false } });
    expect(layers.map((l) => l.name)).toEqual(["obsidian", "mine"]);
    const o = resolveOptions({ preset: { name: "mine", extends: "obsidian", chrome: { statusBar: false } } });
    expect(o.presetName).toBe("mine");
    expect(o.chrome.toolbar).toBe("none");
    expect(o.chrome.statusBar).toBe(false);
    expect(o.className).toContain("rst-preset-obsidian");
  });

  it("enables the bubble menu for the floating toolbar", () => {
    expect(resolveOptions({ chrome: { toolbar: "floating", bubbleMenu: false } }).chrome.bubbleMenu).toBe(true);
  });

  it("rejects unknown presets", () => {
    expect(() => resolveOptions({ preset: "nope" as never })).toThrow(/Unknown preset/);
  });

  it("merges message overrides", () => {
    expect(resolveOptions({ locale: "en", messages: { "cmd.bold": "Strong" } }).messages["cmd.bold"]).toBe("Strong");
  });
});

describe("document format", () => {
  it("defaults to mdx", () => {
    expect(resolveOptions().format).toBe("mdx");
    expect(pipelineOptionsFrom(resolveOptions())).toMatchObject({ format: "mdx", mdx: true });
  });

  it("md forces MDX-only features off and passes through to the pipeline", () => {
    const o = resolveOptions({ format: "md", features: { customJsx: true, allowEsm: true, allowExpressions: true } });
    expect(o.format).toBe("md");
    expect(o.features).toMatchObject({ customJsx: false, allowEsm: false, allowExpressions: false });
    expect(pipelineOptionsFrom(o)).toMatchObject({ format: "md", mdx: false, allowEsm: false, allowExpressions: false });
    const p = createPipeline({ format: "md", mdx: true, allowExpressions: true });
    expect(p.options).toMatchObject({ format: "md", mdx: false, allowExpressions: false });
  });
});

describe("pipelineOptionsFrom", () => {
  it("mirrors feature flags so all engines parse identically", () => {
    const o = resolveOptions({ preset: "compact" });
    const p = pipelineOptionsFrom(o);
    expect(p).toMatchObject({ mdx: false, rawHtml: false, callouts: false, frontmatter: false });
    const pipeline = createPipeline(p);
    expect(pipeline.parse("<div>x</div>\n").diagnostics.map((d) => d.code)).toEqual(["raw-html-disallowed"]);
    expect(pipeline.parse("> [!note] x\n").tree!.children[0]!.type).toBe("blockquote");
  });
});

describe("createComponentRegistry", () => {
  it("requires PascalCase names", () => {
    expect(() => createComponentRegistry([{ name: "video", kind: "flow", hasChildren: false }])).toThrow(/PascalCase/);
    const r = createComponentRegistry([{ name: "Ui.Card", kind: "flow", hasChildren: true }]);
    expect(r.has("Ui.Card")).toBe(true);
    expect(r.list()).toHaveLength(1);
  });
});

describe("content language", () => {
  it("keeps UI direction, editing defaults, and language overrides independent", () => {
    expect(resolveOptions({ locale: "fa", contentLanguage: "en-GB" })).toMatchObject({
      locale: "fa", dir: "ltr", uiDir: "rtl", features: { normalizePersianOnPaste: false, sourceMonospace: true },
    });
    expect(resolveOptions({ locale: "en", contentLanguage: "fa-IR" })).toMatchObject({
      locale: "en", dir: "rtl", uiDir: "ltr", features: { normalizePersianOnPaste: true },
    });
    expect(resolveOptions({ locale: "en", contentLanguage: "ar", dir: "ltr", features: { normalizePersianOnPaste: true } }))
      .toMatchObject({ dir: "ltr", features: { normalizePersianOnPaste: true } });
    expect(resolveOptions({ locale: "en", contentLanguage: "invalid tag" }).dir).toBe("ltr");
  });

  it("keeps zoom and line spacing in range", () => {
    expect(resolveOptions({ layout: { zoom: 9, lineSpacing: 0 } }).layout).toMatchObject({ zoom: 2, lineSpacing: 0.7 });
    expect(resolveOptions({ layout: { zoom: Number.NaN } }).layout.zoom).toBe(1);
  });
});
