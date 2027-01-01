import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium, firefox } from "@playwright/test";
import { build } from "vite";

const output = "test-results/export-probe";
const tools = "node_modules/.cache/raasta-pdf/node_modules";
const requireTool = createRequire(resolve(tools, "../package.json"));
const { PDFiumLibrary } = requireTool("@hyzyla/pdfium");
const typst = "@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler";
const files = {
  "typst.mjs": `${typst}.mjs`,
  "typst.wasm": `${typst}_bg.wasm`,
  "pdfmake.js": "pdfmake/build/pdfmake.min.js",
  "font.ttf": "vazirmatn/fonts/ttf/Vazirmatn-Regular.ttf",
  "pdf.min.mjs": "pdfjs-dist/build/pdf.min.mjs",
  "pdf.worker.min.mjs": "pdfjs-dist/build/pdf.worker.min.mjs",
};
const assets = new Map([["/", { contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" }]]);
const sizes = {};
for (const [name, path] of Object.entries(files)) {
  const body = await readFile(`${tools}/${path}`);
  const contentType = name.endsWith("wasm")
    ? "application/wasm"
    : name.endsWith("ttf")
      ? "font/ttf"
      : "text/javascript";
  assets.set("/" + name, { body, contentType });
  sizes[name] = { bytes: body.length, gzip: gzipSync(body).length };
}
for (const name of ["inspect", "engines"]) {
  const body = await readFile(new URL(`./${name}.mjs`, import.meta.url));
  assets.set(`/${name}.mjs`, { body, contentType: "text/javascript" });
}

const bundle = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    lib: { entry: "packages/renderer/src/index.ts", formats: ["es"], fileName: () => "renderer.js" },
  },
});
for (const entry of bundle[0].output) {
  assets.set("/" + entry.fileName, { body: entry.code ?? entry.source, contentType: "text/javascript" });
}

async function prepare(page) {
  const markdown = await readFile("fixtures/export/page.md", "utf8");
  const data = await page.evaluate(async (markdown) => {
    const { renderToDom, rendererCss } = await import("/renderer.js");
    const style = document.createElement("style");
    style.textContent = rendererCss + "@font-face{font-family:Vazirmatn;src:url(/font.ttf)} .rst-content{width:460px}";
    document.head.append(style);
    await document.fonts.load("16px Vazirmatn");
    document.body.append(renderToDom(markdown, { format: "md" }));
    const cells = (selector) => Array.from(document.querySelectorAll(selector), (el) => el.textContent);
    return {
      title: document.querySelector("h1").textContent,
      paragraphs: Array.from(document.querySelectorAll(".rst-content > p"))
        .slice(0, 3)
        .map((p) => ({
          text: p.textContent,
          rtl: p.dir === "rtl",
        })),
      code: document.querySelector(".rst-code-block code").textContent.trim(),
      url: document.querySelector("a").href,
      header: cells("th"),
      row: cells("td"),
    };
  }, markdown);
  await page.locator('[data-mermaid-state="ready"] svg').waitFor({ timeout: 10000 });
  await page.evaluate(() => document.fonts.ready);
  for (const [name, selector] of [
    ["math", ".rst-math-display .katex"],
    ["diagram", ".rst-mermaid"],
  ]) {
    data[name] = (await page.locator(selector).screenshot()).toString("base64");
  }
  return data;
}

function textChecks(cover, data) {
  const [phrase, rtl, ltr] = data.paragraphs.map((p) => p.text);
  return {
    persianWord: cover.includes(phrase.split(" ")[0]),
    persianPhrase: cover.includes(phrase),
    mixedRtl: cover.includes(rtl),
    mixedLtr: cover.includes(ltr),
  };
}

async function readCover(library, bytes) {
  const document = await library.loadDocument(bytes);
  try {
    return document.getPage(0).getText();
  } finally {
    document.destroy();
  }
}

async function run(type, library) {
  const browser = await type.launch();
  try {
    // Firefox rejects even intercepted navigations in offline mode. Both browsers use a closed resource list.
    const context = await browser.newContext({
      offline: type === chromium,
      deviceScaleFactor: 2,
      serviceWorkers: "block",
    });
    const unexpected = [];
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      const resource = url.origin === "https://probe.invalid" && assets.get(url.pathname);
      if (resource) return route.fulfill(resource);
      unexpected.push(url.href);
      return route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => console.error(error));
    page.on("console", (message) => {
      if (message.type() === "error") console.error(message.text());
    });
    await page.goto("https://probe.invalid/");
    const data = await prepare(page);
    assert.deepEqual(
      data.paragraphs.map((p) => p.rtl),
      [true, true, false],
    );
    assert.equal(data.header.length, 3);
    assert.equal(data.row.length, 3);
    for (const engine of ["typst", "pdfmake"]) {
      const name = `${type.name()}-${engine}`;
      const { pdf, previews, ...report } = await page.evaluate(
        async ({ engine, data }) => {
          const { probe } = await import("/inspect.mjs");
          return probe(engine, data);
        },
        { engine, data },
      );
      const bytes = Buffer.from(pdf, "base64");
      await writeFile(`${output}/${name}.pdf`, bytes);
      report.pdfiumCover = await readCover(library, bytes);
      report.pdfium = textChecks(report.pdfiumCover, data);
      report.pdfjs = textChecks(report.result.pages[0], data);
      report.passed = [report.checks, report.pdfjs, report.pdfium].every((group) =>
        Object.values(group).every(Boolean),
      );
      for (const [index, png] of previews.entries()) {
        await writeFile(`${output}/${name}-${index + 1}.png`, Buffer.from(png, "base64"));
      }
      report.browser = browser.version();
      await writeFile(`${output}/${name}.json`, JSON.stringify(report, null, 2));
      console.log(name, report.passed ? "PASS" : "FAIL", report.checks, report.timing, report.result.position);
      console.table({ pdfjs: report.pdfjs, pdfium: report.pdfium });
      if (!report.passed && process.argv.includes("--check")) process.exitCode = 1;
    }
    assert.deepEqual(unexpected, []);
  } finally {
    await browser.close();
  }
}

await mkdir(output, { recursive: true });
console.table(sizes);
await writeFile(`${output}/sizes.json`, JSON.stringify(sizes, null, 2));
const library = await PDFiumLibrary.init();
try {
  for (const browser of [chromium, firefox]) await run(browser, library);
} finally {
  library.destroy();
}
