import { pageNumberLanguage } from "./language.js";
import { fa } from "./i18n/fa.js";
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
    expect(style.pageNumbers).toMatchObject({ enabled: true, format: "full", language: "auto" });
    style.grid.width = 2;
    expect(preview.grid.width).toBe(0.75);
  });
  it("defaults to a light page even with a dark editor", () => {
    const dark = { ...preview, mode: "dark" as const, background: "#111111", size: 15 };
    expect(resolveExportStyle(dark)).toMatchObject({ mode: "light", background: "#ffffff", size: 15 });
    const style = resolveExportStyle(dark, {}, { light: preview });
    expect(style).toMatchObject({ mode: "light", background: preview.background, size: 15 });
  });
  it("keeps page border inset independent from table borders", () => {
    expect(resolveExportStyle(preview).frame.margin).toBe(12);
    const style = resolveExportStyle(preview, { frame: { kind: "solid", margin: 22 } });
    expect(style.frame.margin).toBe(22);
    expect(style.grid).toEqual(preview.grid);
    for (const margin of [-1, 101, NaN]) {
      expect(() => resolveExportStyle(preview, { frame: { margin } })).toThrow(RangeError);
    }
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
  it("uses document prose for auto numbering and content language for neutral documents", () => {
    expect(pageNumberLanguage(fa.pageOf("1", "2") + "\n\n~~~ts\nconst value = 'English code';\n~~~", "en")).toBe(
      "persian",
    );
    expect(pageNumberLanguage("English document", "fa")).toBe("english");
    expect(pageNumberLanguage("123", "fa-IR")).toBe("persian");
    expect(pageNumberLanguage("123", "en-US")).toBe("english");
  });
  const defaults: PageNumbers = {
    enabled: true,
    format: "plain",
    language: "english",
    align: "outside",
    hideFirst: false,
  };
  const digits = new Intl.NumberFormat("fa");
  it.each([
    ["english", "plain", "14"],
    ["english", "fraction", "14 / 37"],
    ["english", "full", "Page 14 of 37"],
    ["roman", "plain", "xiv"],
    ["roman", "fraction", "xiv / xxxvii"],
    ["roman", "full", "Page xiv of xxxvii"],
    ["persian", "plain", digits.format(14)],
    ["persian", "fraction", digits.format(14) + " / " + digits.format(37)],
    ["persian", "full", fa.pageOf(digits.format(14), digits.format(37))],
  ] as const)("formats %s %s", (language, format, expected) => {
    expect(pageLabel(14, 37, { ...defaults, language, format })).toBe(expected);
  });
  it("can turn numbers off without losing their format", () => {
    expect(pageLabel(2, 5, { ...defaults, enabled: false, format: "fraction" })).toBe("");
  });
  it("hides the cover without renumbering later pages", () => {
    const options = { ...defaults, hideFirst: true };
    expect(pageLabel(1, 5, options)).toBe("");
    expect(pageLabel(2, 5, options)).toBe("2");
    expect(() => pageLabel(6, 5, options)).toThrow(RangeError);
  });
});
