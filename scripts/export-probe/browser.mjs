import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium, firefox } from "@playwright/test";
import { build } from "vite";

const output = "test-results/export-probe";
await mkdir(output, { recursive: true });
const bundle = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    minify: false,
    target: "esnext",
    rolldownOptions: {
      input: {
        editor: "packages/editor/src/index.ts",
        renderer: "packages/renderer/src/index.ts",
        api: "packages/export/src/index.ts",
        components: "apps/workbench/src/components.ts",
      },
      preserveEntrySignatures: "strict",
      output: { entryFileNames: "[name].js" },
    },
  },
});
const assets = new Map(bundle.output.map((entry) => ["/" + entry.fileName, entry.code ?? entry.source]));
const styles = (
  await Promise.all(["tokens", "lab"].map((name) => readFile("apps/site/src/styles/" + name + ".css", "utf8")))
).join("\n");
const { getDocument, OPS } = await import("../../packages/export/node_modules/pdfjs-dist/legacy/build/pdf.mjs");
async function checkMath(bytes, expected) {
  const task = getDocument({ data: new Uint8Array(bytes) });
  try {
    const pdf = await task.promise;
    let count = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const ops = await page.getOperatorList();
      count += ops.fnArray.filter((op) => op === OPS.paintImageXObject).length;
    }
    assert.ok(expected > 40);
    assert.equal(count, expected, "Every equation should be present in the saved PDF");
  } finally {
    await task.destroy();
  }
}
async function inspectPdf(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes) });
  try {
    const pdf = await task.promise;
    const text = [];
    const links = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      if (n === 1) {
        const ops = await page.getOperatorList();
        const images = ops.argsArray.filter((_, idx) => ops.fnArray[idx] === OPS.paintImageXObject);
        assert.equal(images.length, 2, "Expected a display formula and a diagram");
        const [, width, height] = images[0];
        // The summation limits require the full KaTeX display height.
        assert.ok(height > width * 0.37 && height < width * 0.5, "Unexpected summation layout");
      }
      links.push(...(await page.getAnnotations()));
      text.push(
        (await page.getTextContent()).items
          .map((i) => i.str)
          .join("")
          .replaceAll(/\s/g, ""),
      );
    }
    assert.ok(links.some((link) => link.url === "https://example.com/docs"));
    assert.ok(links.some((link) => link.dest));
    const start = text.findIndex((page) => page.includes("IndexNameDescription"));
    assert.ok(start >= 0 && start < text.length - 1);
    for (const page of text.slice(start)) assert.ok(page.includes("IndexNameDescription"));
    for (const page of text.slice(0, start)) assert.ok(!page.includes("English"));
    return text;
  } finally {
    await task.destroy();
  }
}
const value = await readFile("fixtures/export/page.md", "utf8");
const sample =
  value.trimEnd() +
  "\n" +
  Array.from({ length: 79 }, (_, i) =>
    value
      .trim()
      .split("\n")
      .at(-1)
      .replace("| 1 |", "| " + (i + 2) + " |"),
  ).join("\n");
for (const type of [chromium, firefox]) {
  const browser = await type.launch();
  try {
    const requested = [];
    const page = await browser.newPage({ offline: type === chromium, serviceWorkers: "block" });
    page.setDefaultTimeout(9000);
    page.on("pageerror", (e) => console.error(e));
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 800));
    });
    await page.route("**/*", (request) => {
      const url = new URL(request.request().url());
      requested.push(url.pathname);
      if (url.origin !== "https://export.invalid") throw new Error(url.href);
      if (url.pathname === "/")
        return request.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="utf-8"><div id="actions"></div><div id="editor"></div><div class="lab-preview-host"></div><div id="embed" style="height:740px"></div>',
        });
      const body = assets.get(url.pathname);
      if (!body) throw new Error(url.pathname);
      const contentType = url.pathname.endsWith(".wasm")
        ? "application/wasm"
        : url.pathname.endsWith(".ttf")
          ? "font/ttf"
          : "text/javascript";
      return request.fulfill({ contentType, body });
    });
    await page.goto("https://export.invalid");
    await page.addStyleTag({ content: styles });
    await page.evaluate(async (value) => {
      const { createEditor } = await import("/editor.js");
      const { createPreview } = await import("/renderer.js");
      const api = await import("/api.js");
      const editor = createEditor(document.querySelector("#editor"), { format: "md", mode: "source", value });
      const preview = createPreview(document.querySelector(".lab-preview-host"), { format: "md" });
      preview.update(value);
      const source = { editor, preview };
      const button = api.mountExportButton(document.querySelector("#actions"), source);
      window.test = { api, source, button };
    }, sample);
    assert.equal(
      requested.some((path) => path.endsWith(".wasm")),
      false,
    );
    const meta = await page.evaluate(async () => {
      const { api, source } = window.test;
      const style = api.capturePreviewStyle(source.preview);
      const pages = [];
      for (const options of [
        {},
        {
          mode: "dark",
          font: "Parastoo",
          latinFont: "Source Serif 4",
          size: 14,
          paper: "a5",
          frame: { kind: "solid", margin: 20 },
          grid: { kind: "dashed" },
          pageNumbers: { format: "fraction", language: "english", align: "outside", hideFirst: true },
        },
      ]) {
        const file = await api.exportPdf(source, options);
        pages.push({ pages: file.pages, bytes: file.bytes.toBase64(), warnings: file.warnings });
      }
      return { style, pages, after: api.capturePreviewStyle(source.preview) };
    });
    assert.deepEqual(meta.style, meta.after);
    assert.deepEqual(meta.style.layout.markers, ["disc", "circle", "square"]);
    assert.equal(meta.style.ink, "#15191f");
    for (const [i, result] of meta.pages.entries()) {
      assert.deepEqual(result.warnings, []);
      const pages = await inspectPdf(Buffer.from(result.bytes, "base64"));
      assert.equal(pages.length, result.pages);
      if (i === 1) {
        assert.ok(!pages[0].includes("1/" + pages.length));
        for (let n = 2; n <= pages.length; n++) assert.ok(pages[n - 1].includes(n + "/" + pages.length));
      }
      await writeFile(
        output + "/" + type.name() + "-" + (i ? "book" : "inherited") + ".pdf",
        Buffer.from(result.bytes, "base64"),
      );
    }
    assert.ok(meta.pages[1].pages > meta.pages[0].pages);
    await page.getByRole("button", { name: "Export PDF", exact: true }).click();
    await page.locator(".rst-export canvas,.rst-export p:not(:empty)").first().waitFor({ timeout: 15000 });
    console.log(await page.locator(".rst-export output, .rst-export p").allTextContents());
    const save = page.getByRole("button", { name: "Save PDF" });
    await page.locator(".rst-export canvas").first().waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("combobox", { name: "Language" }).selectOption("english");
    const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
    await download.saveAs(output + "/" + type.name() + "-download.pdf");
    const saved = await inspectPdf(await readFile(output + "/" + type.name() + "-download.pdf"));
    assert.equal(saved.length, await page.locator(".rst-export canvas").count());
    for (const [idx, text] of saved.entries()) assert.ok(text.includes("Page" + (idx + 1) + "of" + saved.length));
    await page.getByRole("button", { name: "Close export" }).click();
    await page.evaluate(() => {
      const { api, source } = window.test;
      window.test.embed = api.mountExportWorkspace(document.querySelector("#embed"), { editor: source.editor });
    });
    await page.locator("#embed canvas,#embed p:not(:empty)").first().waitFor();
    console.log(await page.locator("#embed output,#embed p").allTextContents());
    await page.locator("#embed canvas").first().waitFor({ timeout: 10000 });
    await page.evaluate(() => window.test.source.editor.setValue("Short document", { emit: true }));
    await page.waitForFunction(() => document.querySelectorAll("#embed canvas").length === 1);
    const spacing = page.getByRole("spinbutton", { name: "Line spacing" });
    await page.evaluate(() => window.test.source.editor.updateOptions({ layout: { lineSpacing: 1.2 } }));
    await page.waitForFunction(() => document.querySelector("#embed input[max='1.5']").value === "1.2");
    await spacing.fill("0.8");
    await page.evaluate(() => window.test.source.editor.updateOptions({ layout: { lineSpacing: 1 } }));
    assert.equal(await spacing.inputValue(), "0.8");
    await page.getByRole("button", { name: "Use editor spacing" }).click();
    assert.equal(await spacing.inputValue(), "1");
    await page.evaluate(() => window.test.embed.destroy());
    assert.equal(await page.locator(".rst-export").count(), 0);
    await checkCodeAndDiagrams(page, type.name());
    await checkListMarkers(page, type.name());
    await checkSpacing(page, "split");
    await checkSpacing(page, "wysiwyg");
    for (const name of [
      "math-heavy",
      "kitchen-sink",
      "xss-expressions",
      "xss-vectors",
      "jsx-components",
      "callouts",
      "export/notes",
      "md-literals",
    ]) {
      const format = name === "md-literals" ? "md" : "mdx";
      const input = await readFile("fixtures/" + name + "." + format, "utf8");
      const result = await page.evaluate(
        async ({ value, format, chapters }) => {
          const { api } = window.test;
          const { createEditor } = await import("/editor.js");
          const host = document.createElement("div");
          document.body.append(host);
          const { sampleComponents } = await import("/components.js");
          const editor = createEditor(host, {
            format,
            mode: "source",
            locale: "en",
            components: sampleComponents,
            value,
          });
          try {
            const file = await api.exportPdf(
              { editor },
              {
                font: "Estedad",
                breakBeforeHeadings: chapters,
                frame: { kind: "dotted" },
              },
            );
            const { renderToHtml } = await import("/renderer.js");
            const equations = renderToHtml(value, { format }).split('class="katex"').length - 1;
            return {
              equations,
              bytes: file.bytes.toBase64(),
              warnings: file.warnings,
              changed: editor.getValue() !== value,
              unsafe: !!window.__xss,
            };
          } finally {
            editor.destroy();
            host.remove();
          }
        },
        { value: input, format, chapters: name === "export/notes" },
      );
      assert.equal(result.unsafe, false);
      assert.equal(result.changed, false);
      if (name === "math-heavy") {
        assert.deepEqual(result.warnings, []);
        await checkMath(Buffer.from(result.bytes, "base64"), result.equations);
      }
      if (["jsx-components", "callouts", "export/notes", "md-literals"].includes(name)) {
        await checkRichContent(name, Buffer.from(result.bytes, "base64"));
      }
      console.log(name, result.warnings);
      await writeFile(
        output + "/" + type.name() + "-" + name.replace("export/", "") + ".pdf",
        Buffer.from(result.bytes, "base64"),
      );
    }
    console.log(type.name(), "passed");
  } finally {
    await browser.close();
  }
}

async function checkSpacing(page, mode) {
  const samples = await page.evaluate(async (mode) => {
    const { api } = window.test;
    const { createEditor } = await import("/editor.js");
    const host = document.createElement("div");
    document.body.append(host);
    const value = [
      "# One",
      "Alpha  \nEcho",
      "Bravo",
      "## Two",
      "Charlie",
      "### Three",
      "#### Four",
      "##### Five",
      "###### Six",
      "Delta",
    ].join("\n\n");
    const editor = createEditor(host, { format: "md", mode, value, layout: { lineSpacing: 0.8 } });
    try {
      await editor.ready;
      const results = [];
      for (const lineSpacing of [0.8, 1.2]) {
        const file = await api.exportPdf({ editor }, lineSpacing === 0.8 ? {} : { lineSpacing });
        if (editor.getOptions().layout.lineSpacing !== 0.8) throw new Error("Export changed the editor");
        editor.updateOptions({ layout: { lineSpacing } });
        await new Promise(requestAnimationFrame);
        const root = host.querySelector(mode === "split" ? ".rst-preview .rst-content" : ".rst-wysiwyg .ProseMirror");
        const blocks = Array.from(root.querySelectorAll(":scope > :is(h1,h2,h3,h4,h5,h6,p)"));
        const start = blocks[0].getBoundingClientRect().top;
        const positions = blocks.map((el) => {
          const css = getComputedStyle(el);
          const y =
            el.getBoundingClientRect().top - start + parseFloat(css.paddingTop) + parseFloat(css.lineHeight) / 2;
          return {
            text: el.textContent.startsWith("Alpha") ? "Alpha" : el.textContent,
            center: y * 0.75,
            size: parseFloat(css.fontSize) * 0.75,
            height: parseFloat(css.lineHeight) * 0.75,
          };
        });
        results.push({ lineSpacing, positions, data: file.bytes.toBase64() });
      }
      return results;
    } finally {
      editor.destroy();
      host.remove();
    }
  }, mode);
  for (const { lineSpacing, positions, data } of samples) {
    const task = getDocument({ data: new Uint8Array(Buffer.from(data, "base64")) });
    try {
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const { items } = await page.getTextContent();
      assert.equal(positions.length, 10);
      const differences = positions.map(({ text, center, size }) => {
        const item = items.find((i) => i.str === text);
        assert.ok(item, text);
        assert.ok(Math.abs(item.height - size) < 0.1);
        const actual = page.view[3] - item.transform[5] - 0.3 * size - 48;
        return +(actual - center).toFixed(2);
      });
      const delta = Math.max(...differences.map(Math.abs));
      console.log(mode, lineSpacing, "maximum vertical difference in points", delta);
      assert.ok(delta < 0.25, differences.join(", "));
      const baseline = (text) => items.find((i) => i.str === text).transform[5];
      assert.ok(Math.abs(baseline("Alpha") - baseline("Echo") - positions[1].height) < 0.1);
    } finally {
      await task.destroy();
    }
  }
}

async function checkListMarkers(page, browser) {
  const input = await readFile("fixtures/export/lists.md", "utf8");
  const data = await page.evaluate(async (value) => {
    const { api } = window.test;
    const { createEditor } = await import("/editor.js");
    const host = document.createElement("div");
    document.body.append(host);
    const editor = createEditor(host, { format: "md", mode: "source", contentLanguage: "fa", value });
    try {
      return (await api.exportPdf({ editor })).bytes.toBase64();
    } finally {
      editor.destroy();
      host.remove();
    }
  }, input);
  const bytes = Buffer.from(data, "base64");
  await writeFile(output + "/" + browser + "-lists.pdf", bytes);
  const task = getDocument({ data: new Uint8Array(bytes) });
  try {
    const pdf = await task.promise;
    const sheet = await pdf.getPage(1);
    const { items } = await sheet.getTextContent();
    const words = items.filter((i) => i.str?.trim() && i.str !== ".");

    const digits = new Intl.NumberFormat("fa", { useGrouping: false });
    for (const [number, rtl] of [
      [8, false],
      [9, true],
      [1, false],
      [2, true],
      [10, false],
      [11, true],
      [3, true],
      [4, false],
    ]) {
      const label = rtl ? digits.format(number) : String(number);
      const marker = words.find((i) => i.str.replaceAll(".", "").trim() === label);
      assert.ok(marker, "Missing list marker " + label);
      const x = marker.transform[4];
      assert.equal(x > sheet.view[2] / 2, rtl);
      const line = words.find((i) => i !== marker && Math.abs(i.transform[5] - marker.transform[5]) < 1);
      assert.ok(line, "Marker must share the first line's baseline");
      const gap = rtl ? x - (line.transform[4] + line.width) : line.transform[4] - (x + marker.width);
      assert.ok(gap > 0 && gap < 14, "Unexpected marker gap " + gap);
    }
  } finally {
    await task.destroy();
  }
}

async function checkRichContent(name, bytes) {
  const task = getDocument({ data: new Uint8Array(bytes) });
  try {
    const pdf = await task.promise;
    const colors = new Set();
    const links = [];
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      pages.push((await page.getTextContent()).items.filter((item) => item.str?.trim()));
      links.push(...(await page.getAnnotations()));
      const ops = await page.getOperatorList();
      ops.fnArray.forEach((op, i) => {
        if (op === OPS.setFillRGBColor || op === OPS.setStrokeRGBColor) colors.add(ops.argsArray[i][0]);
      });
    }
    const first = pages[0];
    const word = (text) => first.find((item) => item.str.includes(text));
    if (name === "jsx-components") {
      for (const color of ["#2563eb", "#d97706", "#dc2626", "#15803d", "#6366f1"]) {
        assert.ok(colors.has(color), "Missing MDX component color " + color);
      }
      assert.ok(links.some((link) => link.url === "https://example.com/mdast.mp4"));
    } else if (name === "md-literals") {
      assert.ok(links.some((link) => link.url === "mailto:user@example.com"));
      assert.ok(links.some((link) => link.url?.startsWith("https://example.com/")));
    } else if (name === "callouts") {
      for (const color of ["#0b7285", "#2b8a3e", "#b35c00", "#c92a2a"]) {
        assert.ok(colors.has(color), "Missing callout color " + color);
      }
      assert.ok(word("Shift").transform[4] < word("Space").transform[4]);
      assert.ok(word("Note").transform[4] < 110);
    } else {
      assert.equal(pdf.numPages, 2);
      for (const items of pages) {
        assert.equal(items.filter((item) => item.str.includes("English")).length, 1);
      }
      const persian = new Intl.NumberFormat("fa").format(2);
      const markers = first.filter((item) => item.str === persian);
      assert.equal(markers.length, 2, "Persian citation and note should use the same digit");
      assert.ok(markers[1].transform[4] > 490 && markers[1].transform[5] < 100);
      assert.ok(word("English").transform[4] < 110 && word("English").transform[5] < 100);
      assert.ok(!pages[1].some((item) => item.str.includes(persian)));
      const baseline = word("Alpha").transform[5];
      for (const text of ["InlineCode", "Stable"]) {
        assert.ok(Math.abs(word(text).transform[5] - baseline) < 0.1, text + " baseline shifted");
      }
    }
  } finally {
    await task.destroy();
  }
}

async function checkCodeAndDiagrams(page, browser) {
  const results = await page.evaluate(async () => {
    const { api } = window.test;
    const { createEditor } = await import("/editor.js");
    const host = document.createElement("div");
    document.body.append(host);
    const value = [
      "~~~ts{1}",
      "const result = client.fetch(user.id) ?? null;",
      "/* first",
      "second */",
      "~~~",
      "",
      "~~~unknown",
      "<tag>#literal</tag>",
      "~~~",
      "",
      "~~~mermaid",
      "flowchart LR",
      "  A[Source] --> B[Preview]",
      "~~~",
    ].join("\n");
    const editor = createEditor(host, { value, format: "md", mode: "split", theme: "light" });
    try {
      const samples = [];
      for (const [mode, mermaidStyle] of [
        ["light", "default"],
        ["light", "redux-color"],
        ["dark", "neo"],
      ]) {
        editor.updateOptions({ theme: mode, mermaidStyle });
        editor.root.style.setProperty("--rst-syntax-function", "#a548cd");
        const code = editor.root.querySelector(".rst-preview pre code.language-ts");
        const colors = {};
        for (const name of ["keyword", "function", "propertyName", "operator", "null", "comment"]) {
          const span = code.querySelector(".tok-" + name);
          const word = span.textContent.split("\n")[0];
          const rgb = getComputedStyle(span).color.match(/\d+/g);
          colors[word] = "#" + rgb.map((v) => Number(v).toString(16).padStart(2, "0")).join("");
        }
        const result = await api.exportPdf({ editor }, { mode });
        samples.push({
          colors,
          bytes: result.bytes.toBase64(),
          warnings: result.warnings,
          unchanged: value === editor.getValue(),
        });
      }
      return samples;
    } finally {
      editor.destroy();
      host.remove();
    }
  });
  const diagrams = [];
  assert.notEqual(results[0].colors.const, results[2].colors.const);
  for (const [i, result] of results.entries()) {
    assert.ok(result.unchanged);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.colors.fetch, "#a548cd");
    const bytes = Buffer.from(result.bytes, "base64");
    await writeFile(output + "/" + browser + "-syntax-" + i + ".pdf", bytes);
    const task = getDocument({ data: new Uint8Array(bytes) });
    try {
      const pdf = await task.promise;
      const sheet = await pdf.getPage(1);
      const ops = await sheet.getOperatorList();
      const runs = [];
      let fill;
      for (const [idx, op] of ops.fnArray.entries()) {
        const args = ops.argsArray[idx];
        if (op === OPS.setFillRGBColor) fill = args[0];
        if (op === OPS.showText) {
          const text = args[0].map((g) => g.unicode).join("");
          if (runs.at(-1)?.fill === fill && runs.length) runs.at(-1).text += text;
          else runs.push({ fill, text });
        }
        if (op === OPS.paintImageXObject) {
          const image = await new Promise((resolve) => sheet.objs.get(args[0], resolve));
          diagrams.push(image.data);
        }
      }
      for (const [word, color] of Object.entries(result.colors)) {
        assert.ok(
          runs.some((run) => run.fill === color && run.text.includes(word)),
          "Missing PDF token " + word + " in " + color,
        );
      }
      assert.ok(
        runs
          .map((run) => run.text)
          .join("")
          .includes("<tag>#literal</tag>"),
      );
    } finally {
      await task.destroy();
    }
  }
  assert.equal(diagrams.length, 3);
  assert.ok(!Buffer.from(diagrams[0]).equals(Buffer.from(diagrams[1])), "Diagram style should affect the saved PDF");
}
