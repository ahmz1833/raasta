import type { ChromeConfig, EditorOptions, FeatureFlags, LayoutConfig } from "../src/index.js";

export const TEST_FEATURES: FeatureFlags = {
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

const TEST_CHROME: ChromeConfig = {
  toolbar: "full",
  bubbleMenu: true,
  slashMenu: true,
  modeSwitcher: true,
  statusBar: true,
  blockHandles: false,
  outline: false,
};

const TEST_LAYOUT: Partial<LayoutConfig> = {
  splitCollapseWidthPx: 720,
  toolbarOverflow: "menu",
  splitRatio: 0.5,
  zoom: 1,
  lineSpacing: 1,
};

/**
 * Editor options that spell out what tests rely on, so that a new default only
 * changes `defaults.test.ts`. A preset other than `cms` keeps its own settings.
 */
export function testOptions(options: EditorOptions = {}): EditorOptions {
  const base: EditorOptions = { ...options, locale: options.locale ?? "en", format: options.format ?? "mdx" };
  if (options.preset && options.preset !== "cms") return base;
  // It follows the content language unless a test sets it.
  const { normalizePersianOnPaste: _, ...features } = TEST_FEATURES;
  return {
    ...base,
    preset: "cms",
    mode: options.mode ?? "wysiwyg",
    features: { ...features, ...options.features },
    chrome: { ...TEST_CHROME, ...options.chrome },
    layout: { ...TEST_LAYOUT, ...options.layout },
  };
}
