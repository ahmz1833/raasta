import type { MermaidStyle } from "@raasta/core";
import { renderMermaidSvg, sanitizeMermaidSvg } from "@raasta/renderer";
import type { ExportStyle } from "./index.js";

export async function raster(svg: string, width: number, height: number) {
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  const scale = Math.min(3, 4096 / Math.max(width, height));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (!ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value !== 0))
    throw new Error("Empty graphic");
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error("Cannot encode graphic");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: width * 0.75 };
}

export async function diagram(code: string, style: ExportStyle, mermaidStyle: MermaidStyle) {
  const svg = sanitizeMermaidSvg(
    await renderMermaidSvg(code, { theme: style.mode, mermaidStyle, fontFamily: style.font }),
    document,
  );
  if (!svg) throw new Error("Invalid diagram");
  const { width, height } = svg.viewBox.baseVal;
  if (!width || !height) throw new Error("Missing view box");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  return raster(new XMLSerializer().serializeToString(svg), width, height);
}
