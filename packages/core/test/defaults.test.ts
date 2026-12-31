import { describe, expect, it } from "vitest";
import { createPipeline, resolveOptions, type EditorPresetName } from "../src/index.js";

// The only place that states default values. Other tests set the options they depend on.
describe("defaults", () => {
  it("opens an English MDX editor in WYSIWYG mode", () => {
    expect(resolveOptions()).toMatchObject({
      presetName: "cms",
      locale: "en",
      contentLanguage: "en",
      dir: "ltr",
      uiDir: "ltr",
      format: "mdx",
      mode: "wysiwyg",
    });
  });

  it("turns on writing features, and keeps code execution off", () => {
    expect(resolveOptions().features).toEqual({
      modes: ["wysiwyg", "source", "split"],
      gfmTables: true,
      taskLists: true,
      strikethrough: true,
      autolinks: true,
      math: true,
      mermaid: true,
      callouts: true,
      codeBlocks: true,
      images: true,
      frontmatter: true,
      rawHtml: true,
      customJsx: true,
      unknownComponents: true,
      allowEsm: false,
      allowExpressions: false,
      inputRules: true,
      smartPairs: true,
      tabIndents: false,
      findReplace: true,
      zwnjShortcuts: true,
      showInvisibles: false,
      normalizePersianOnPaste: false,
      pasteDigits: "keep",
      scrollSync: true,
      justifyParagraphs: false,
      spellcheck: false,
      sourceLineNumbers: true,
      sourceActiveLine: true,
      sourceWordWrap: true,
      sourceMonospace: true,
    });
  });

  it("shows the full toolbar and status bar", () => {
    const { chrome } = resolveOptions();
    expect(chrome).toMatchObject({
      toolbarVariant: "full",
      bubbleMenu: true,
      slashMenu: true,
      modeSwitcher: ["wysiwyg", "source", "split"],
      statusBar: { wordCount: true, mode: true, dir: true, zwnjIndicator: true, diagnostics: true },
      blockHandles: false,
      outline: false,
    });
    expect((chrome.toolbar as string[]).slice(0, 2)).toEqual(["undo", "redo"]);
  });

  it("lays out the editor", () => {
    expect(resolveOptions().layout).toEqual({
      minHeight: "16rem",
      maxHeight: "none",
      height: "auto",
      splitCollapseWidthPx: 720,
      toolbarOverflow: "menu",
      contentMaxWidth: "52rem",
      splitRatio: 0.5,
      lineNumberPosition: "auto",
      zoom: 1,
      lineSpacing: 1,
      fontFamily: "",
      codeFontFamily: "",
    });
  });

  it("keeps code execution off in a bare pipeline", () => {
    expect(createPipeline().options).toMatchObject({ format: "mdx", allowEsm: false, allowExpressions: false });
  });

  it.each<[EditorPresetName, string, string[], string]>([
    ["cms", "wysiwyg", ["wysiwyg", "source", "split"], "full"],
    ["obsidian", "wysiwyg", ["wysiwyg", "source"], "none"],
    ["typora", "wysiwyg", ["wysiwyg", "source"], "none"],
    ["compact", "wysiwyg", ["wysiwyg"], "compact"],
    ["source-only", "source", ["source", "split"], "compact"],
  ])("the %s preset opens in %s", (preset, mode, modes, toolbar) => {
    const options = resolveOptions({ preset });
    expect(options.mode).toBe(mode);
    expect(options.features.modes).toEqual(modes);
    expect(options.chrome.toolbarVariant).toBe(toolbar);
  });
});
