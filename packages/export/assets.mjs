import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { decompress } from "wawoff2";

await mkdir("assets", { recursive: true });
await copyFile(
  "node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm",
  "assets/compiler.wasm",
);
await copyFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "assets/pdf.worker.mjs");
for (const [name, subset] of Object.entries({
  estedad: "arabic",
  roboto: "latin",
  "open-sans": "latin",
  "source-serif-4": "latin",
  "jetbrains-mono": "latin",
  "fira-code": "latin",
})) {
  const folder = "node_modules/@fontsource-variable/" + name;
  const input = await readFile(`${folder}/files/${name}-${subset}-wght-normal.woff2`);
  await writeFile("assets/" + name + ".ttf", await decompress(input));
  await copyFile(folder + "/LICENSE", "assets/" + name + ".txt");
}

// The PDF compiler needs separate faces to select a bold weight.
for (const [name, subset] of [
  ["vazirmatn", "arabic"],
  ["inter", "latin"],
]) {
  const folder = "node_modules/@fontsource/" + name;
  await copyFile(folder + "/LICENSE", "assets/" + name + ".txt");
  for (const weight of [400, 700]) {
    const face = await readFile(`${folder}/files/${name}-${subset}-${weight}-normal.woff2`);
    await writeFile(`assets/${name}${weight === 700 ? "-Bold" : ""}.ttf`, await decompress(face));
  }
}
for (const suffix of ["", "-Bold"]) {
  await copyFile(`node_modules/parastoo-font/dist/Parastoo${suffix}.ttf`, `assets/parastoo${suffix}.ttf`);
  const iranSans = await readFile(`node_modules/nullik-font/fonts/IRANSansX${suffix || "-Regular"}.woff2`);
  await writeFile(`assets/iransansx${suffix}.ttf`, await decompress(iranSans));
}
await copyFile("node_modules/vazir-code-font/dist/Vazir-Code.ttf", "assets/vazir-code.ttf");
for (const [source, target] of [
  ["parastoo-font", "parastoo"],
  ["nullik-font", "iransansx"],
  ["vazir-code-font", "vazir-code"],
]) {
  await copyFile(`node_modules/${source}/LICENSE`, `assets/${target}.txt`);
}
