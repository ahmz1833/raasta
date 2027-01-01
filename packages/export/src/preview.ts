import { measureLayout } from "./layout.js";
import type { Border, ColorMode, PreviewStyle } from "./index.js";

function borderKind(value: string): Border["kind"] {
  return value === "dashed" || value === "dotted" || value === "none" ? value : "solid";
}

export function capturePreviewStyle(
  preview: { dom: HTMLElement; flush(): void },
  mode?: ColorMode,
  spacing?: number,
): PreviewStyle {
  preview.flush();
  const root = preview.dom.querySelector<HTMLElement>(".rst-content, .ProseMirror");
  const view = root?.ownerDocument.defaultView;
  if (!root || !view || !root.isConnected) throw new Error("Mount the Raasta preview before capturing its style");
  const body = view.getComputedStyle(root);
  const css = (selector: string) => {
    const element = root.querySelector(selector);
    return element ? view.getComputedStyle(element) : undefined;
  };
  const points = (value: string) => parseFloat(value) * 0.75;
  const size = points(body.fontSize);
  const theme = mode ?? (body.colorScheme === "dark" ? "dark" : "light");
  const token = (key: string, fallback: string) => body.getPropertyValue("--rst-" + key).trim() || fallback;
  const color = colorReader(root.ownerDocument);
  const families = (value: string) =>
    value.split(",").map((s) =>
      s
        .trim()
        .replace(/^['"]|['"]$/g, "")
        .replace(/ Variable$/, ""),
    );
  const fonts = families(body.fontFamily);
  const grid = css("td,th");
  const code = css("pre");
  const title = css("h1");
  const row = css("tbody tr:nth-child(2)");
  let background = token("bg", theme === "dark" ? "#1b1c1f" : "#ffffff");
  for (let el: HTMLElement | null = root; el; el = el.parentElement) {
    const fill = view.getComputedStyle(el).backgroundColor;
    if (fill !== "rgba(0, 0, 0, 0)" && fill !== "transparent") {
      background = fill;
      break;
    }
  }
  const lineSpacing = spacing ?? (parseFloat(token("line-spacing", "1")) || 1);
  if (!Number.isFinite(lineSpacing) || lineSpacing < 0.7 || lineSpacing > 1.5)
    throw new RangeError("Line spacing must be between 0.7 and 1.5");
  const layout = measureLayout(root, color, lineSpacing);
  return {
    layout,
    mode: theme,
    font: fonts.find((name) => /^(Vazirmatn|Estedad|Parastoo|IRANSansX|IRANSansWeb|Peyda)$/.test(name)) ?? fonts[0]!,
    latinFont: fonts.find((name) => /^(Inter|Roboto|Open Sans|Source Serif 4)$/.test(name)) ?? "Inter",
    size,
    lineHeight: layout.lineHeight,
    lineSpacing,
    ink: color(body.color),
    background: color(background),
    heading: color(title?.color ?? body.color),
    headingScale: layout.headings[0]!.scale,
    accent: color(css("a")?.color ?? token("accent", "#0b7285")),
    codeFont: families(code?.fontFamily ?? token("font-mono", "monospace"))[0]!,
    inlineMathScale: points(css(".rst-math-inline .katex")?.fontSize ?? "") / size || 1.12,
    displayMathScale: points(css(".rst-math-display .katex")?.fontSize ?? "") / size || 1.18,
    codeScale: code ? points(code.fontSize) / size : layout.code.scale,
    codeBackground: color(css(".rst-code-block")?.backgroundColor ?? token("code-bg", "#f6f8fa")),
    tint: color(css("th")?.backgroundColor ?? token("surface", "#f6f8fa")),
    grid: {
      kind: borderKind(grid?.borderTopStyle ?? "solid"),
      width: grid ? points(grid.borderTopWidth) || 0.75 : 0.75,
      color: color(grid?.borderTopColor ?? token("border", "#d8dee4")),
    },
    stripes: !!row && row.backgroundColor !== "rgba(0, 0, 0, 0)",
  };
}

export function colorReader(doc: Document) {
  const paint = doc.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  return function color(value: string) {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = value;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return "#" + [r, g, b, ...(a === 255 ? [] : [a])].map((channel) => channel!.toString(16).padStart(2, "0")).join("");
  };
}
