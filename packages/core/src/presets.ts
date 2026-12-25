import type {
  ChromeConfig,
  EditorPreset,
  EditorPresetName,
  FeatureFlags,
  LayoutConfig,
  ToolbarItemId,
} from "./types.js";

export const DEFAULT_FEATURES: FeatureFlags = {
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
};

export const DEFAULT_CHROME: ChromeConfig = {
  toolbar: "full",
  bubbleMenu: true,
  slashMenu: true,
  modeSwitcher: true,
  statusBar: true,
  blockHandles: false,
  outline: false,
};

export const DEFAULT_LAYOUT: LayoutConfig = {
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
};

export const TOOLBAR_FULL: ToolbarItemId[] = [
  "undo", "redo", "|",
  "heading", "bold", "italic", "strike", "code", "link", "|",
  "bulletList", "orderedList", "taskList", "blockquote", "callout", "|",
  "codeBlock", "mathBlock", "table", "image", "component", "hr", "|",
  "toggleDir", "insertZwnj", "toggleInvisibles", "|",
  "mode", "fullscreen",
];

export const TOOLBAR_COMPACT: ToolbarItemId[] = [
  "bold", "italic", "link", "|",
  "bulletList", "orderedList", "|",
  "toggleDir", "insertZwnj",
];

export const PRESETS: Record<EditorPresetName, EditorPreset> = {
  cms: {
    name: "cms",
    mode: "wysiwyg",
  },
  obsidian: {
    name: "obsidian",
    mode: "wysiwyg",
    features: { modes: ["wysiwyg", "source"] },
    chrome: {
      toolbar: "none",
      modeSwitcher: false,
      blockHandles: true,
      statusBar: { wordCount: true, mode: true, dir: false, zwnjIndicator: false, diagnostics: true },
    },
    layout: { contentMaxWidth: "46rem" },
    className: "rst-preset-obsidian",
  },
  typora: {
    name: "typora",
    mode: "wysiwyg",
    features: { modes: ["wysiwyg", "source"] },
    chrome: { toolbar: "none", modeSwitcher: false, statusBar: false, outline: true },
    layout: { contentMaxWidth: "44rem" },
    className: "rst-preset-typora",
  },
  compact: {
    name: "compact",
    mode: "wysiwyg",
    features: {
      modes: ["wysiwyg"],
      rawHtml: false,
      customJsx: false,
      frontmatter: false,
      callouts: false,
    },
    chrome: { toolbar: "compact", statusBar: false, modeSwitcher: false, slashMenu: true },
    layout: { minHeight: "7rem", contentMaxWidth: "none" },
    className: "rst-preset-compact",
  },
  "source-only": {
    name: "source-only",
    mode: "source",
    features: { modes: ["source", "split"] },
    chrome: { toolbar: "compact", bubbleMenu: false, slashMenu: false },
  },
};
