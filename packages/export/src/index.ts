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
  format: "none" | "plain" | "full" | "fraction" | "persian" | "roman";
  align: "left" | "center" | "right" | "outside";
  hideFirst: boolean;
}

export interface ExportStyle extends PreviewStyle {
  frame: Border;
  pageNumbers: PageNumbers;
}

export type StyleOverrides = Partial<
  Omit<ExportStyle, "layout" | "lineHeight" | "lineSpacing" | "mode" | "grid" | "frame" | "pageNumbers">
> & {
  mode?: ColorMode | "follow";
  grid?: Partial<Border>;
  frame?: Partial<Border>;
  pageNumbers?: Partial<PageNumbers>;
};

export function resolveExportStyle(
  preview: PreviewStyle,
  options: StyleOverrides = {},
  palettes: Partial<Record<ColorMode, PreviewStyle>> = {},
): ExportStyle {
  const { mode, grid, frame, pageNumbers, ...overrides } = options;
  const theme = !mode || mode === "follow" || mode === preview.mode ? preview : palettes[mode];
  if (!theme || (mode && mode !== "follow" && theme.mode !== mode)) throw new Error("Missing export palette");
  return {
    ...preview,
    mode: theme.mode,
    background: theme.background,
    ink: theme.ink,
    accent: theme.accent,
    heading: theme.heading,
    codeBackground: theme.codeBackground,
    tint: theme.tint,
    ...overrides,
    grid: { ...preview.grid, color: theme.grid.color, ...grid },
    frame: { kind: "none", color: theme.accent, width: 1, ...frame },
    pageNumbers: { format: "none", align: "center", hideFirst: false, ...pageNumbers },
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
  if (options.hideFirst && page === 1) return "";
  switch (options.format) {
    case "none":
      return "";
    case "plain":
      return String(page);
    case "full":
      return `Page ${page} of ${total}`;
    case "fraction":
      return `${page} / ${total}`;
    case "persian":
      return new Intl.NumberFormat("fa", { useGrouping: false }).format(page);
    case "roman":
      return roman(page);
  }
}

import type { EditorController } from "@raasta/core";
import type { PreviewHandle } from "@raasta/renderer";

export interface ExportSource {
  editor: Pick<EditorController, "root" | "getValue" | "getOptions"> & Partial<Pick<EditorController, "on">>;
  preview?: Pick<PreviewHandle, "dom" | "flush">;
  palettes?: Partial<Record<ColorMode, PreviewStyle>>;
  filename?: string;
  resolveImage?: (src: string) => Promise<Uint8Array | undefined>;
}

export interface PdfOptions extends StyleOverrides {
  lineSpacing?: number;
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
