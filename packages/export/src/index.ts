import { en } from "./i18n/en.js";
import { fa } from "./i18n/fa.js";

export { capturePreviewStyle } from "./preview.js";

export type ColorMode = "light" | "dark";

export interface Border {
  kind: "none" | "solid" | "dashed" | "dotted";
  width: number;
  color: string;
}

export interface PreviewStyle {
  layout?: ReturnType<typeof import("./layout.js").measureLayout>;
  mode: ColorMode;
  font: string;
  latinFont: string;
  codeFont: string;
  size: number;
  lineHeight: number;
  lineSpacing: number;
  headingScale: number;
  codeScale: number;
  inlineMathScale?: number;
  displayMathScale?: number;
  ink: string;
  background: string;
  accent: string;
  heading: string;
  tint: string;
  codeBackground: string;
  grid: Border;
  stripes: boolean;
}

export interface PageNumbers {
  enabled: boolean;
  format: "plain" | "fraction" | "full";
  language: "auto" | "english" | "persian" | "roman";
  align: "left" | "center" | "right" | "outside";
  hideFirst: boolean;
}

export interface ExportStyle extends PreviewStyle {
  frame: Border & { margin: number };
  pageNumbers: PageNumbers;
}

export type StyleOverrides = Partial<
  Omit<ExportStyle, "layout" | "lineHeight" | "lineSpacing" | "mode" | "grid" | "frame" | "pageNumbers">
> & {
  mode?: ColorMode;
  grid?: Partial<Border>;
  frame?: Partial<ExportStyle["frame"]>;
  pageNumbers?: Partial<PageNumbers>;
};

function defaultPalette(mode: ColorMode, preview: PreviewStyle) {
  const [background, ink, accent, tint, border] =
    mode === "light"
      ? (["#ffffff", "#1f2328", "#0b7285", "#f7f7f5", "#e1e0dc"] as const)
      : (["#1b1c1f", "#e6e6e3", "#3bc9db", "#232428", "#36383e"] as const);
  return {
    mode,
    background,
    ink,
    accent,
    heading: ink,
    tint,
    codeBackground: tint,
    grid: { ...preview.grid, color: border },
  };
}

export function resolveExportStyle(
  preview: PreviewStyle,
  options: StyleOverrides = {},
  palettes: Partial<Record<ColorMode, PreviewStyle>> = {},
): ExportStyle {
  const { mode = "light", grid, frame, pageNumbers, ...overrides } = options;
  const theme = mode === preview.mode ? preview : (palettes[mode] ?? defaultPalette(mode, preview));
  if (theme.mode !== mode) throw new Error("Mismatched export palette");
  if (frame?.margin !== undefined && (!Number.isFinite(frame.margin) || frame.margin < 0 || frame.margin > 100))
    throw new RangeError("Page border margin must be between 0 and 100 points");
  return {
    ...preview,
    ...alternateLayout(preview, mode, palettes[mode]?.layout),
    mode: theme.mode,
    background: theme.background,
    ink: theme.ink,
    accent: theme.accent,
    heading: theme.heading,
    codeBackground: theme.codeBackground,
    tint: theme.tint,
    ...overrides,
    grid: { ...preview.grid, color: theme.grid.color, ...grid },
    frame: { kind: "none", color: theme.accent, width: 1, margin: 12, ...frame },
    pageNumbers: {
      enabled: true,
      format: "full",
      language: "auto",
      align: "center",
      hideFirst: false,
      ...pageNumbers,
    },
  };
}

function alternateLayout(preview: PreviewStyle, mode: ColorMode, palette: PreviewStyle["layout"]) {
  const { layout } = preview;
  if (!layout || mode === preview.mode) return {};
  const colors = palette?.callout.colors ?? {
    ...layout.callout.colors,
    ...(mode === "light"
      ? { note: "#0b7285", tip: "#2b8a3e", warning: "#b35c00", danger: "#c92a2a", quote: "#6a6f76" }
      : { note: "#3bc9db", tip: "#69db7c", warning: "#ffa94d", danger: "#ff6b6b", quote: "#9a9ca1" }),
  };
  return {
    layout: {
      ...layout,
      markerColor: palette?.markerColor ?? colors.quote ?? layout.markerColor,
      callout: { ...layout.callout, colors },
    },
  };
}

function roman(n: number) {
  const values = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ] as const;
  let result = "";
  for (const [value, digit] of values) {
    result += digit.repeat(Math.floor(n / value));
    n %= value;
  }
  return result;
}

export function pageLabel(page: number, total: number, options: PageNumbers) {
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(total) || page < 1 || page > total)
    throw new RangeError("Page must be between 1 and the page count");
  if (!options.enabled || (options.hideFirst && page === 1)) return "";
  const persian = options.language === "persian";
  const number = persian
    ? new Intl.NumberFormat("fa", { useGrouping: false }).format
    : options.language === "roman"
      ? roman
      : String;
  const current = number(page);
  if (options.format === "plain") return current;
  const count = number(total);
  if (options.format === "fraction") return `${current} / ${count}`;
  return (persian ? fa : en).pageOf(current, count);
}

import type { EditorController, MdxComponentSpec, PropValue } from "@raasta/core";
import type { PreviewHandle } from "@raasta/renderer";

export type PdfComponent =
  | { kind: "panel"; title?: string; accent?: string; icon?: "info" | "warning" | "danger"; edge?: "start" | "top" }
  | { kind: "group"; title?: string }
  | { kind: "badge"; color: string }
  | { kind: "video"; title?: string; src: string }
  | { kind: "figure"; caption?: string; src: string };

export interface PdfComponentSpec extends MdxComponentSpec {
  pdf(props: Readonly<Record<string, PropValue>>): PdfComponent;
}

export interface ExportSource {
  editor: Pick<EditorController, "root" | "getValue" | "getOptions"> & Partial<Pick<EditorController, "on">>;
  preview?: Pick<PreviewHandle, "dom" | "flush">;
  palettes?: Partial<Record<ColorMode, PreviewStyle>>;
  filename?: string;
  fonts?: readonly { family: string; urls: readonly string[] }[];
  resolveImage?: (src: string) => Promise<Uint8Array | undefined>;
}

export interface PdfOptions extends StyleOverrides {
  lineSpacing?: number;
  justifyParagraphs?: boolean | "follow";
  paper?: "a4" | "a5" | "us-letter";
  landscape?: boolean;
  margin?: number;
  breakBeforeHeadings?: boolean;
}

export interface PdfArtifact {
  bytes: Uint8Array<ArrayBuffer>;
  pages: number;
  warnings: string[];
}

export async function exportPdf(source: ExportSource, options: PdfOptions = {}): Promise<PdfArtifact> {
  const { renderPdf } = await import("./pdf.js");
  return renderPdf(source, options);
}

export { mountExportButton, mountExportWorkspace } from "./mount.js";
