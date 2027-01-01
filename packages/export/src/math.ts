import { katexCss, renderToDom } from "@raasta/renderer";
import { raster } from "./graphics.js";
import type { ExportStyle } from "./index.js";

const fonts = new Map<string, Promise<string>>();
function inlineFont(url: string) {
  if (url.startsWith("data:")) return url;
  let pending = fonts.get(url);
  if (!pending) {
    pending = fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error("Cannot load KaTeX font");
        const bytes = new Uint8Array(await response.arrayBuffer());
        return "data:font/woff2;base64," + btoa(String.fromCharCode(...bytes));
      })
      .catch((error) => {
        fonts.delete(url);
        throw error;
      });
    fonts.set(url, pending);
  }
  return pending;
}

// An SVG image cannot load the surrounding page's fonts. Embed just the KaTeX families this formula uses.
async function embeddedCss(formula: HTMLElement) {
  const families = new Set<string>();
  for (const span of formula.querySelectorAll("span")) {
    const family = getComputedStyle(span).fontFamily.split(",")[0]!.replaceAll('"', "");
    families.add(family);
  }
  const rules = katexCss().match(/@font-face\{[^}]*\}/g) ?? [];
  const faces = await Promise.all(
    rules.map(async (rule) => {
      const family = rule.match(/font-family:([^;]+)/)?.[1];
      const url = rule.match(/url\(([^)]+)\)/)?.[1];
      if (!family || !url || !families.has(family)) return "";
      return rule.replace(url, await inlineFont(url));
    }),
  );
  return faces.join("") + katexCss(false);
}

export async function equation(tex: string, display: boolean, style: ExportStyle) {
  const frag = renderToDom({
    type: "root",
    children: display
      ? [{ type: "math", value: tex }]
      : [{ type: "paragraph", children: [{ type: "inlineMath", value: tex }] }],
  });
  const formula = frag.querySelector<HTMLElement>(".katex");
  if (!formula) throw new Error("Invalid TeX");
  formula.querySelector(".katex-mathml")?.remove();
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none";
  const shadow = host.attachShadow({ mode: "closed" });
  const box = document.createElement("div");
  const css = document.createElement("style");
  css.textContent = katexCss(false);
  box.style.cssText = "display:inline-block;white-space:nowrap;direction:ltr;line-height:1;padding:2px";
  box.style.fontSize = style.size + "pt";
  box.style.color = style.ink;
  formula.style.fontSize = (display ? (style.displayMathScale ?? 1.18) : (style.inlineMathScale ?? 1.12)) + "em";
  const baseline = document.createElement("span");
  baseline.style.display = "inline-block";
  box.append(css, formula, baseline);
  shadow.append(box);
  document.body.append(host);
  try {
    css.textContent = await embeddedCss(formula);
    box.getBoundingClientRect();
    await document.fonts.ready;
    const bounds = box.getBoundingClientRect();
    const width = Math.ceil(bounds.width) + 1;
    const height = Math.ceil(bounds.height) + 1;
    const descent = (height - (baseline.getBoundingClientRect().top - bounds.top)) * 0.75;
    const markup = new XMLSerializer().serializeToString(box);
    const image = await raster(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`,
      width,
      height,
    );
    return { ...image, descent };
  } finally {
    host.remove();
  }
}
