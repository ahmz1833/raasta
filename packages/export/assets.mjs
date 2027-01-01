import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { decompress } from "wawoff2";

await mkdir("assets", { recursive: true });
await copyFile(
  "node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm",
  "assets/compiler.wasm",
);
await copyFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "assets/pdf.worker.mjs");
for (const [name, subset] of Object.entries({
  vazirmatn: "arabic",
  estedad: "arabic",
  parastoo: "arabic",
  inter: "latin",
  "source-serif-4": "latin",
  "jetbrains-mono": "latin",
  "fira-code": "latin",
})) {
  const variable = name !== "parastoo";
  const folder = "node_modules/@fontsource" + (variable ? "-variable" : "") + "/" + name;
  const input = await readFile(`${folder}/files/${name}-${subset}-${variable ? "wght" : "400"}-normal.woff2`);
  await writeFile("assets/" + name + ".ttf", await decompress(input));
  await copyFile(folder + "/LICENSE", "assets/" + name + ".txt");
}
