import { describe, expect, it } from "vitest";
import { pageLabel, resolveExportStyle, type PreviewStyle, type PageNumbers } from "./index.js";

const preview: PreviewStyle = {
  mode: "light",
  font: "Vazirmatn",
  latinFont: "Inter",
  codeFont: "JetBrains Mono",
  size: 12,
  lineHeight: 1.9,
  lineSpacing: 1,
  headingScale: 1.9,
  codeScale: 0.875,
  ink: "#121212",
  heading: "#152123",
  accent: "#176778",
  background: "#fffdf9",
  tint: "#eeeeee",
  codeBackground: "#cccccc",
  stripes: true,
  grid: { kind: "solid", width: 0.75, color: "#bbbbbb" },
};

describe("export styling", () => {
  it("starts from the active preview and leaves its settings untouched", () => {
    const style = resolveExportStyle(preview);
    expect(style).toMatchObject(preview);
    expect(style.frame.kind).toBe("none");
    expect(style.pageNumbers.format).toBe("none");
    style.grid.width = 2;
    expect(preview.grid.width).toBe(0.75);
  });
  it("changes the palette without losing inherited typography or explicit overrides", () => {
    const dark = {
      ...preview,
      mode: "dark" as const,
      size: 9,
      background: "#121212",
      grid: { ...preview.grid, color: "#777777" },
    };
    const style = resolveExportStyle(preview, { mode: "dark", ink: "#ffffff", grid: { kind: "dotted" } }, { dark });
    expect(style).toMatchObject({
      background: dark.background,
      ink: "#ffffff",
      size: 12,
      grid: { kind: "dotted", width: 0.75, color: "#777777" },
    });
  });
});

describe("page labels", () => {
  const defaults: PageNumbers = { format: "plain", align: "outside", hideFirst: false };
  it.each([
    ["none", ""],
    ["plain", "14"],
    ["full", "Page 14 of 37"],
    ["fraction", "14 / 37"],
    ["roman", "xiv"],
    ["persian", new Intl.NumberFormat("fa").format(14)],
  ] as const)("formats %s", (format, expected) => {
    expect(pageLabel(14, 37, { ...defaults, format })).toBe(expected);
  });
  it("hides the cover without renumbering later pages", () => {
    const options = { ...defaults, hideFirst: true };
    expect(pageLabel(1, 5, options)).toBe("");
    expect(pageLabel(2, 5, options)).toBe("2");
    expect(() => pageLabel(6, 5, options)).toThrow(RangeError);
  });
});
