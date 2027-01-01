import { describe, expect, it } from "vitest";
import { createPipeline, resolveOptions, type EditorMode, type EditorPresetName } from "../src/index.js";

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
      theme: "auto",
      mermaidStyle: "default",
      readOnly: false,
      injectStyles: true,
      value: "",
      placeholder: "",
      className: "",
      components: [],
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
    expect((chrome.toolbar as string[]).join(" ").split(" | ")).toEqual([
      "undo redo",
      "heading bold italic strike code link",
      "bulletList orderedList taskList blockquote callout",
      "codeBlock mathBlock table image component hr",
      "toggleDir insertZwnj toggleInvisibles",
      "mode fullscreen",
    ]);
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

  it("reads all of MDX in a bare pipeline, except code", () => {
    expect(createPipeline().options).toEqual({
      format: "mdx",
      gfm: true,
      tables: true,
      taskLists: true,
      strikethrough: true,
      autolinks: true,
      math: true,
      frontmatter: true,
      callouts: true,
      mdx: true,
      rawHtml: true,
      allowEsm: false,
      allowExpressions: false,
      unknownComponents: true,
    });
  });

  const noBars = { toolbarVariant: "none", modeSwitcher: false };
  it.each<[EditorPresetName, EditorMode, object]>([
    ["cms", "wysiwyg", {}],
    [
      "obsidian",
      "wysiwyg",
      {
        ...noBars,
        modes: ["wysiwyg", "source"],
        blockHandles: true,
        statusBar: { wordCount: true, mode: true, dir: false, zwnjIndicator: false, diagnostics: true },
        contentMaxWidth: "46rem",
      },
    ],
    [
      "typora",
      "wysiwyg",
      { ...noBars, modes: ["wysiwyg", "source"], statusBar: false, outline: true, contentMaxWidth: "44rem" },
    ],
    [
      "compact",
      "wysiwyg",
      {
        modes: ["wysiwyg"],
        rawHtml: false,
        customJsx: false,
        frontmatter: false,
        callouts: false,
        toolbarVariant: "compact",
        statusBar: false,
        modeSwitcher: false,
        minHeight: "7rem",
        contentMaxWidth: "none",
      },
    ],
    [
      "source-only",
      "source",
      {
        modes: ["source", "split"],
        modeSwitcher: ["source", "split"],
        toolbarVariant: "compact",
        bubbleMenu: false,
        slashMenu: false,
      },
    ],
  ])("the %s preset opens in %s and changes only its own settings", (preset, mode, changes) => {
    const flat = (name: EditorPresetName) => {
      const { features, chrome, layout } = resolveOptions({ preset: name });
      const { toolbar: _, ...rest } = { ...features, ...chrome, ...layout };
      return rest;
    };
    expect(resolveOptions({ preset }).mode).toBe(mode);
    expect(flat(preset)).toEqual({ ...flat("cms"), ...changes });
  });
});
