import { DEFAULT_LOCALE, MERMAID_STYLES } from "@raasta/core";
import type {
  ChromeConfig,
  DocumentFormat,
  EditorMode,
  EditorPresetName,
  FeatureFlags,
  LayoutConfig,
  Locale,
  TextDirection,
  ThemeName,
} from "@raasta/core";

export type WidthSetting = number | "100%";
export type HeightSetting = "auto" | "400px" | "fill";
export type FontSetting = "vazirmatn" | "system";
export type PaletteSetting = "default" | "custom";

export interface WorkbenchState {
  preset: EditorPresetName;
  /** Undefined = preset default. */
  mode: EditorMode | undefined;
  fixture: string;
  /** Undefined = follow the loaded fixture's file format (mdx for custom text). */
  format: DocumentFormat | undefined;
  width: WidthSetting;
  height: HeightSetting;
  locale: Locale;
  theme: ThemeName;
  mermaidStyle: (typeof MERMAID_STYLES)[number];
  dir: TextDirection | undefined;
  font: FontSetting;
  palette: PaletteSetting;
  minimal: boolean;
  readOnly: boolean;
  inspector: boolean;
  tab: string;
  /** Granular overrides layered on top of the preset. Only keys the user touched. */
  features: Partial<FeatureFlags>;
  chrome: Partial<ChromeConfig>;
  layout: Partial<LayoutConfig>;
}

export const PRESET_NAMES: EditorPresetName[] = ["cms", "obsidian", "typora", "compact", "source-only"];
export const MODES: EditorMode[] = ["wysiwyg", "source", "split"];

export const BOOLEAN_FEATURES = [
  "gfmTables",
  "taskLists",
  "strikethrough",
  "autolinks",
  "math",
  "mermaid",
  "callouts",
  "codeBlocks",
  "images",
  "frontmatter",
  "rawHtml",
  "customJsx",
  "unknownComponents",
  "allowEsm",
  "allowExpressions",
  "inputRules",
  "smartPairs",
  "tabIndents",
  "findReplace",
  "zwnjShortcuts",
  "showInvisibles",
  "normalizePersianOnPaste",
  "scrollSync",
  "justifyParagraphs",
  "spellcheck",
  "sourceLineNumbers",
  "sourceActiveLine",
  "sourceWordWrap",
  "sourceMonospace",
] as const satisfies ReadonlyArray<keyof FeatureFlags>;

export const BOOLEAN_CHROME = ["bubbleMenu", "slashMenu", "modeSwitcher", "statusBar", "blockHandles", "outline"] as const satisfies ReadonlyArray<
  keyof ChromeConfig
>;

const NUMERIC_LAYOUT = ["splitCollapseWidthPx", "splitRatio", "zoom", "lineSpacing"] as const satisfies ReadonlyArray<keyof LayoutConfig>;

const DEFAULTS: WorkbenchState = {
  preset: "cms",
  mode: undefined,
  fixture: "kitchen-sink",
  format: undefined,
  width: "100%",
  height: "auto",
  locale: DEFAULT_LOCALE,
  theme: "light",
  mermaidStyle: "default",
  dir: undefined,
  font: "vazirmatn",
  palette: "default",
  minimal: false,
  readOnly: false,
  inspector: true,
  tab: "output",
  features: {},
  chrome: {},
  layout: {},
};

const bool = (v: string) => v === "1" || v === "true";

function parseWidth(v: string | null): WidthSetting {
  if (!v || v === "100%" || v === "full") return "100%";
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : "100%";
}

export function readState(search = location.search): WorkbenchState {
  const p = new URLSearchParams(search);
  const s: WorkbenchState = structuredClone(DEFAULTS);
  const preset = p.get("preset");
  if (preset && (PRESET_NAMES as string[]).includes(preset)) s.preset = preset as EditorPresetName;
  const mode = p.get("mode");
  if (mode && (MODES as string[]).includes(mode)) s.mode = mode as EditorMode;
  s.fixture = p.get("fixture") ?? s.fixture;
  const format = p.get("format");
  if (format === "md" || format === "mdx") s.format = format;
  s.width = parseWidth(p.get("width"));
  const height = p.get("height");
  if (height === "400px" || height === "fill" || height === "auto") s.height = height;
  const locale = p.get("locale");
  if (locale === "fa" || locale === "en") s.locale = locale;
  const theme = p.get("theme");
  if (theme === "light" || theme === "dark" || theme === "auto") s.theme = theme;
  s.mermaidStyle = MERMAID_STYLES.find((style) => style === p.get("mermaidStyle")) ?? s.mermaidStyle;
  const dir = p.get("dir");
  if (dir === "rtl" || dir === "ltr") s.dir = dir;
  if (p.get("font") === "system") s.font = "system";
  if (p.get("palette") === "custom") s.palette = "custom";
  s.minimal = p.get("chrome") === "minimal";
  s.readOnly = bool(p.get("readOnly") ?? "0");
  if (p.has("inspector")) s.inspector = bool(p.get("inspector")!);
  s.tab = p.get("tab") ?? s.tab;

  for (const [key, value] of p) {
    if (key.startsWith("f.")) {
      const name = key.slice(2);
      if (name === "modes") s.features.modes = value.split(",").filter((m): m is EditorMode => (MODES as string[]).includes(m));
      else if (name === "pasteDigits") s.features.pasteDigits = value as FeatureFlags["pasteDigits"];
      else if ((BOOLEAN_FEATURES as readonly string[]).includes(name)) (s.features as Record<string, unknown>)[name] = bool(value);
    } else if (key.startsWith("c.")) {
      const name = key.slice(2);
      if (name === "toolbar") s.chrome.toolbar = value as ChromeConfig["toolbar"];
      else if ((BOOLEAN_CHROME as readonly string[]).includes(name)) (s.chrome as Record<string, unknown>)[name] = bool(value);
    } else if (key.startsWith("l.")) {
      const name = key.slice(2);
      if (name === "toolbarOverflow") s.layout.toolbarOverflow = value as LayoutConfig["toolbarOverflow"];
      else if ((NUMERIC_LAYOUT as readonly string[]).includes(name)) (s.layout as Record<string, unknown>)[name] = Number(value);
    }
  }
  return s;
}

export function writeState(s: WorkbenchState): void {
  const p = new URLSearchParams();
  const put = (k: string, v: string | undefined, def?: string) => {
    if (v !== undefined && v !== def) p.set(k, v);
  };
  put("preset", s.preset, DEFAULTS.preset);
  put("mode", s.mode);
  put("fixture", s.fixture, DEFAULTS.fixture);
  put("format", s.format);
  put("width", String(s.width), "100%");
  put("height", s.height, DEFAULTS.height);
  put("locale", s.locale, DEFAULTS.locale);
  put("theme", s.theme, DEFAULTS.theme);
  put("mermaidStyle", s.mermaidStyle, DEFAULTS.mermaidStyle);
  put("dir", s.dir);
  put("font", s.font, DEFAULTS.font);
  put("palette", s.palette, DEFAULTS.palette);
  if (s.minimal) p.set("chrome", "minimal");
  if (s.readOnly) p.set("readOnly", "1");
  if (!s.inspector) p.set("inspector", "0");
  put("tab", s.tab, DEFAULTS.tab);
  for (const [k, v] of Object.entries(s.features)) {
    if (v === undefined) continue;
    p.set(`f.${k}`, Array.isArray(v) ? v.join(",") : typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  for (const [k, v] of Object.entries(s.chrome)) {
    if (v === undefined) continue;
    p.set(`c.${k}`, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  for (const [k, v] of Object.entries(s.layout)) if (v !== undefined) p.set(`l.${k}`, String(v));
  // Preserve workbench-only switches across rewrites.
  const current = new URLSearchParams(location.search);
  const impl = current.get("impl");
  if (impl) p.set("impl", impl);
  if (current.get("export") === "download") p.set("export", "download");
  const qs = p.toString();
  history.replaceState(null, "", qs ? `${location.pathname}?${qs}` : location.pathname);
}
