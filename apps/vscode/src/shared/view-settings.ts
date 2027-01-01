import type { FeatureFlags, LayoutConfig, Locale } from "@raasta/editor";
import type { NormalizePersianSetting, ViewChange, ViewSettings } from "./protocol.js";

export const PREVIEW_SETTINGS = [
  "outlineLayout",
  "zoom",
  "lineSpacing",
  "fontFamily",
  "codeFontFamily",
  "justifyParagraphs",
  "mermaidStyle",
] as const;

export const VIEW_SETTINGS = [
  ...PREVIEW_SETTINGS,
  "wysiwyg.showOutline",
  "sourceFontFamily",
  "lineNumberPosition",
  "wordWrap",
  "lineNumbers",
  "highlightActiveLine",
  "sourceMonospace",
  "showInvisibles",
  "smartPairs",
  "inputRules",
  "scrollSync",
  "spellcheck",
  "normalizePersianOnPaste",
  "pasteDigits",
] as const;

type ViewLayoutKey = "zoom" | "lineSpacing" | "fontFamily" | "codeFontFamily";
export type ViewLayoutPatch = Partial<Pick<LayoutConfig, ViewLayoutKey>>;

const VIEW_LAYOUT_KEYS: readonly ViewLayoutKey[] = ["zoom", "lineSpacing", "fontFamily", "codeFontFamily"];

const FEATURE_KEYS = [
  "justifyParagraphs",
  "sourceWordWrap",
  "sourceLineNumbers",
  "sourceActiveLine",
  "sourceMonospace",
  "showInvisibles",
  "smartPairs",
  "inputRules",
  "scrollSync",
  "spellcheck",
  "pasteDigits",
] as const;

export function parseViewSettings(get: (name: string) => unknown): ViewSettings {
  // settings.json can hold anything. Raasta itself keeps numbers within their range.
  const number = (name: string, fallback: number) => {
    const value = get(name);
    return typeof value === "number" ? value : fallback;
  };
  const bool = (name: string, fallback: boolean) => {
    const value = get(name);
    return typeof value === "boolean" ? value : fallback;
  };
  const text = (name: string) => {
    const value = get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const style = text("mermaidStyle");
  const position = text("lineNumberPosition");
  const normalize = text("normalizePersianOnPaste");
  const layout = text("outlineLayout");
  const digits = text("pasteDigits");
  return {
    outlineLayout: layout === "floating" || layout === "docked" ? layout : "auto",
    mermaidStyle:
      style === "classic" || style === "neo" || style === "redux" || style === "redux-color" ? style : "default",
    visualOutline: bool("wysiwyg.showOutline", false),
    zoom: number("zoom", 100) / 100,
    lineSpacing: number("lineSpacing", 0.8),
    fontFamily: text("fontFamily"),
    sourceFontFamily: text("sourceFontFamily"),
    codeFontFamily: text("codeFontFamily"),
    lineNumberPosition: position === "left" || position === "right" ? position : "auto",
    justifyParagraphs: bool("justifyParagraphs", false),
    sourceWordWrap: bool("wordWrap", true),
    sourceLineNumbers: bool("lineNumbers", true),
    sourceActiveLine: bool("highlightActiveLine", true),
    sourceMonospace: bool("sourceMonospace", true),
    showInvisibles: bool("showInvisibles", false),
    smartPairs: bool("smartPairs", true),
    inputRules: bool("inputRules", true),
    scrollSync: bool("scrollSync", true),
    spellcheck: bool("spellcheck", false),
    normalizePersianOnPaste: normalize === "on" || normalize === "off" ? normalize : "auto",
    pasteDigits: digits === "persian" || digits === "latin" ? digits : "keep",
  };
}

export function resolveNormalizePersian(setting: NormalizePersianSetting, locale: Locale): boolean {
  return setting === "auto" ? locale === "fa" : setting === "on";
}

/** CSS value for Markdown source override, keeping codeFontFamily as fallback when both are set. */
export function sourceFontValue(sourceFontFamily: string, codeFontFamily: string): string {
  const source = sourceFontFamily.trim();
  if (!source) return "";
  const code = codeFontFamily.trim();
  if (!code) return source;
  const clean = source.replace(/,\s*$/, "");
  return clean ? `${clean}, ${code}` : source;
}

export function initialEditorPreferences(
  view: ViewSettings,
  locale: Locale,
): {
  layout: Pick<LayoutConfig, "zoom" | "lineSpacing" | "fontFamily" | "codeFontFamily" | "lineNumberPosition">;
  features: Partial<FeatureFlags>;
} {
  return {
    layout: {
      zoom: view.zoom,
      lineSpacing: view.lineSpacing,
      fontFamily: view.fontFamily,
      codeFontFamily: view.codeFontFamily,
      lineNumberPosition: view.lineNumberPosition,
    },
    features: {
      justifyParagraphs: view.justifyParagraphs,
      sourceWordWrap: view.sourceWordWrap,
      sourceLineNumbers: view.sourceLineNumbers,
      sourceActiveLine: view.sourceActiveLine,
      sourceMonospace: view.sourceMonospace,
      showInvisibles: view.showInvisibles,
      smartPairs: view.smartPairs,
      inputRules: view.inputRules,
      scrollSync: view.scrollSync,
      spellcheck: view.spellcheck,
      normalizePersianOnPaste: resolveNormalizePersian(view.normalizePersianOnPaste, locale),
      pasteDigits: view.pasteDigits,
    },
  };
}

export interface ViewDiff {
  viewLayout: ViewLayoutPatch;
  lineNumberPosition?: ViewSettings["lineNumberPosition"];
  features: Partial<FeatureFlags>;
  sourceFontChanged: boolean;
}

/**
 * Only settings that actually changed since the last snapshot are returned, so local toolbar
 * toggles in an open editor survive unrelated settings edits and resets.
 */
export function diffViewSettings(
  previous: ViewSettings,
  next: ViewSettings,
  pending: ViewChange,
  locale: Locale,
): ViewDiff {
  const viewLayout: ViewLayoutPatch = {};
  for (const key of VIEW_LAYOUT_KEYS) {
    if (key in pending) continue;
    if (previous[key] !== next[key]) (viewLayout as Record<string, unknown>)[key] = next[key];
  }
  const lineNumberPosition =
    !("lineNumberPosition" in pending) && previous.lineNumberPosition !== next.lineNumberPosition
      ? next.lineNumberPosition
      : undefined;
  const features: Partial<FeatureFlags> = {};
  for (const key of FEATURE_KEYS) {
    if (previous[key] !== next[key]) (features as Record<string, unknown>)[key] = next[key];
  }
  if (previous.normalizePersianOnPaste !== next.normalizePersianOnPaste) {
    features.normalizePersianOnPaste = resolveNormalizePersian(next.normalizePersianOnPaste, locale);
  }
  const sourceFontChanged =
    previous.sourceFontFamily !== next.sourceFontFamily || previous.codeFontFamily !== next.codeFontFamily;
  return { viewLayout, lineNumberPosition, features, sourceFontChanged };
}
