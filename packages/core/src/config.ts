import { DEFAULT_CHROME, DEFAULT_FEATURES, DEFAULT_LAYOUT, PRESETS, TOOLBAR_COMPACT, TOOLBAR_FULL } from "./presets.js";
import { getMessages, LOCALE_DIR } from "./i18n/index.js";
import type {
  ChromeConfig,
  CommandId,
  EditorMode,
  EditorOptions,
  EditorPreset,
  FeatureFlags,
  LayoutConfig,
  PipelineOptions,
  ResolvedEditorOptions,
  StatusBarConfig,
  ToolbarItemId,
} from "./types.js";

const ALL_STATUS: StatusBarConfig = { wordCount: true, mode: true, dir: true, zwnjIndicator: true, diagnostics: true };

/** Toolbar items that only make sense when a feature is on. */
const ITEM_REQUIRES: Partial<Record<CommandId | "mode", (f: FeatureFlags) => boolean>> = {
  table: (f) => f.gfmTables,
  taskList: (f) => f.taskLists,
  strike: (f) => f.strikethrough,
  mathBlock: (f) => f.math,
  inlineMath: (f) => f.math,
  mermaid: (f) => f.mermaid && f.codeBlocks,
  callout: (f) => f.callouts,
  codeBlock: (f) => f.codeBlocks,
  image: (f) => f.images,
  component: (f) => f.customJsx,
  frontmatter: (f) => f.frontmatter,
  insertZwnj: (f) => f.zwnjShortcuts,
  mode: (f) => f.modes.length > 1,
};

/** Walk `extends` chains so custom presets can build on built-in ones. */
function flattenPreset(preset: EditorPreset | undefined, depth = 0): EditorPreset[] {
  if (!preset || depth > 8) return [];
  const parent = preset.extends ? PRESETS[preset.extends] : undefined;
  return [...flattenPreset(parent, depth + 1), preset];
}

function mergeLayers<T extends object>(base: T, layers: Array<Partial<T> | undefined>): T {
  const out = { ...base };
  for (const layer of layers) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

function compactSeparators(items: ToolbarItemId[]): ToolbarItemId[] {
  const out: ToolbarItemId[] = [];
  for (const item of items) {
    if (item === "|" && (out.length === 0 || out[out.length - 1] === "|")) continue;
    out.push(item);
  }
  while (out[out.length - 1] === "|") out.pop();
  return out;
}

export function resolvePreset(preset: EditorOptions["preset"]): EditorPreset[] {
  if (!preset) return flattenPreset(PRESETS.cms);
  if (typeof preset === "string") {
    const found = PRESETS[preset];
    if (!found) throw new Error(`[raasta] Unknown preset "${preset}"`);
    return flattenPreset(found);
  }
  return flattenPreset(preset);
}

export function resolveOptions(options: EditorOptions = {}): ResolvedEditorOptions {
  const layers = resolvePreset(options.preset);
  const top = layers[layers.length - 1]!;

  const features: FeatureFlags = mergeLayers(DEFAULT_FEATURES, [...layers.map((l) => l.features), options.features]);
  if (features.modes.length === 0) features.modes = ["wysiwyg"];
  const format = options.format ?? "mdx";
  if (format === "md") {
    features.customJsx = false;
    features.allowEsm = false;
    features.allowExpressions = false;
  }
  features.modes = [...new Set(features.modes)];

  const chromeIn: ChromeConfig = mergeLayers(DEFAULT_CHROME, [...layers.map((l) => l.chrome), options.chrome]);
  const layout: LayoutConfig = mergeLayers(DEFAULT_LAYOUT, [...layers.map((l) => l.layout), options.layout]);

  const presetMode = [...layers].reverse().find((l) => l.mode)?.mode;
  let mode: EditorMode = options.mode ?? presetMode ?? features.modes[0]!;
  if (!features.modes.includes(mode)) mode = features.modes[0]!;

  const locale = options.locale ?? "fa";
  const dir = options.dir ?? LOCALE_DIR[locale];

  let toolbar: ResolvedEditorOptions["chrome"]["toolbar"];
  let toolbarVariant: ResolvedEditorOptions["chrome"]["toolbarVariant"];
  if (Array.isArray(chromeIn.toolbar)) {
    toolbar = compactSeparators(chromeIn.toolbar);
    toolbarVariant = "custom";
  } else {
    toolbarVariant = chromeIn.toolbar;
    toolbar =
      chromeIn.toolbar === "full"
        ? TOOLBAR_FULL
        : chromeIn.toolbar === "compact"
          ? TOOLBAR_COMPACT
          : chromeIn.toolbar;
  }
  if (Array.isArray(toolbar)) {
    toolbar = compactSeparators(
      toolbar.filter((id) => {
        const req = ITEM_REQUIRES[id as CommandId];
        return !req || req(features);
      }),
    );
  }

  const statusBar: StatusBarConfig | false =
    chromeIn.statusBar === false
      ? false
      : chromeIn.statusBar === true
        ? { ...ALL_STATUS }
        : { ...ALL_STATUS, ...chromeIn.statusBar };

  const modeSwitcher: EditorMode[] | false =
    chromeIn.modeSwitcher === false || features.modes.length < 2
      ? false
      : chromeIn.modeSwitcher === true
        ? features.modes
        : chromeIn.modeSwitcher.filter((m) => features.modes.includes(m));

  return {
    presetName: top.name,
    format,
    value: options.value ?? "",
    mode,
    locale,
    messages: getMessages(locale, options.messages),
    dir,
    uiDir: options.uiDir ?? LOCALE_DIR[locale],
    placeholder: options.placeholder ?? "",
    readOnly: options.readOnly ?? false,
    theme: options.theme ?? "auto",
    className: [top.className, ...layers.slice(0, -1).map((l) => l.className), options.className]
      .filter(Boolean)
      .join(" "),
    features,
    chrome: {
      ...chromeIn,
      toolbar,
      toolbarVariant,
      statusBar,
      modeSwitcher: modeSwitcher && modeSwitcher.length > 1 ? modeSwitcher : false,
      // Floating toolbar is implemented by the bubble menu.
      bubbleMenu: chromeIn.bubbleMenu || toolbarVariant === "floating",
    },
    layout,
    components: options.components ?? [],
    assets: options.assets,
    extensions: options.extensions ?? {},
    injectStyles: options.injectStyles ?? true,
    name: options.name,
    styleNonce: options.styleNonce,
    katexFontsUrl: options.katexFontsUrl,
    onOpenLink: options.onOpenLink,
  };
}

/** Derive pipeline options from resolved editor options so all engines parse identically. */
export function pipelineOptionsFrom(o: ResolvedEditorOptions): PipelineOptions {
  const f = o.features;
  return {
    format: o.format,
    gfm: true,
    tables: f.gfmTables,
    taskLists: f.taskLists,
    strikethrough: f.strikethrough,
    autolinks: f.autolinks,
    math: f.math,
    frontmatter: f.frontmatter,
    callouts: f.callouts,
    mdx: o.format === "mdx" && f.customJsx,
    rawHtml: f.rawHtml,
    allowEsm: f.allowEsm,
    allowExpressions: f.allowExpressions,
    unknownComponents: f.unknownComponents,
  };
}
