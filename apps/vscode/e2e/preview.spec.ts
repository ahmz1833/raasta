import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { expect, test, type EditorView, type Workbench } from "./harness.js";

/** A plain gray PNG. */
function tallPicture(width = 600, height = 700): Buffer {
  const crc = (data: Buffer) => {
    let c = ~0;
    for (const byte of data) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3, 0x88);
  row[0] = 0;
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PREVIEW = "raasta.preview";

async function openPreview(bench: Workbench, file: string): Promise<EditorView> {
  await bench.host(
    async (vscode, path, type) =>
      void (await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(path), type)),
    bench.path(file),
    PREVIEW,
  );
  await expect.poll(() => bench.tab()).toBe(PREVIEW);
  const view = await bench.view();
  await expect(view.root).toHaveClass("raasta-preview");
  return view;
}

const waitForView = async (view: EditorView, zoom: number, lineSpacing: number) => {
  await expect
    .poll(() =>
      view.root.evaluate((el) => ({
        zoom: Number(el.style.getPropertyValue("--rst-zoom")),
        lineSpacing: Number(el.style.getPropertyValue("--rst-line-spacing")),
      })),
    )
    .toEqual({ zoom: zoom / 100, lineSpacing });
};

/** How far a heading is from the top of the page. */
const topOf = (view: EditorView, heading: string) =>
  view.frame
    .getByRole("heading", { name: heading, exact: true })
    .evaluate((el) => Math.abs(el.getBoundingClientRect().top));

const LONG = Array.from({ length: 80 }, (_, i) => `## Part ${i + 1}\n\nText ${i + 1}\n`).join("\n");

test("the preview looks like the one in split mode", async ({ openFolder }) => {
  const text =
    '# عنوان\n\nمتن with `code` و [link](b.md).\n\n> [!TIP]\n> نکته\n\n- [x] done\n\n| a | ب |\n| - | - |\n| 1 | ۲ |\n\n```js\nreturn 1;\n```\n\n$x^2$\n\n<Unknown a="1">متن</Unknown>\n';
  const bench = await openFolder({ files: { "a.mdx": text }, settings: { "raasta.zoom": 120 } });
  const look = async (view: EditorView) => {
    await expect(view.frame.locator(".rst-content .tok-keyword")).toBeVisible();
    return view.frame.locator(".rst-content").evaluate((content) => ({
      html: content.outerHTML,
      styles: ["h1", "p", "p code", "a", "blockquote, .rst-callout", "td", "pre", ".tok-keyword"].map((selector) => {
        const s = getComputedStyle(content.querySelector(selector)!);
        return [selector, s.color, s.backgroundColor, s.borderColor, s.fontFamily, s.fontSize, s.lineHeight, s.margin];
      }),
    }));
  };
  const split = await look(await bench.open("a.mdx"));
  await bench.command("raasta.openPreview");
  await expect.poll(() => bench.tab()).toBe(PREVIEW);
  const view = await bench.view();
  await expect(view.root).toHaveClass("raasta-preview");
  // The syntax colors arrive a moment after the text.
  await expect.poll(() => look(view)).toEqual(split);
});

test("it shows unsaved text at once, keeps its place and never changes the document", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": `intro\n\n${LONG}` } });
  const view = await openPreview(bench, "a.md");
  const scroller = view.frame.locator(".rst-preview");
  await scroller.click({ position: { x: 300, y: 200 } });
  await bench.page.keyboard.press("PageDown");
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
  await bench.page.waitForTimeout(300);
  const top = await scroller.evaluate((el) => el.scrollTop);
  await bench.edit("a.md", 0, 5, " changed");
  await expect(view.frame.locator(".rst-content p").first()).toHaveText("intro changed");
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(top);

  await scroller.focus();
  for (const key of ["Control+z", "Control+y", "x", "Delete"]) await bench.page.keyboard.press(key);
  await bench.page.waitForTimeout(300);
  expect((await bench.document("a.md"))!.text).toContain("intro changed\n");
  await bench.page.keyboard.press("Control+s");
  await expect.poll(() => bench.read("a.md").toString()).toContain("intro changed\n");
});

test("it follows the theme and the settings while open", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": `\`\`\`js\nreturn 1;\n\`\`\`\n\n${LONG}` } });
  const view = await openPreview(bench, "a.md");
  const scroller = view.frame.locator(".rst-preview");
  const color = (selector: string) =>
    view.frame
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).color);
  await expect.poll(() => color(".tok-keyword")).toBe("rgb(197, 134, 192)");
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
  const place = () => scroller.evaluate((el) => +(el.scrollTop / el.scrollHeight).toFixed(2));
  expect(await place()).toBe(0.5);

  await bench.configure("workbench.colorTheme", "Default High Contrast Light");
  await expect.poll(() => color(".tok-keyword")).toBe("rgb(181, 32, 13)");
  await expect.poll(() => view.root.evaluate((el) => el.style.colorScheme)).toBe("light");
  const size = () =>
    view.frame.locator(".rst-content").evaluate((el) => {
      const { fontSize, fontFamily } = getComputedStyle(el);
      return [Math.round(parseFloat(fontSize)), fontFamily.split(",")[0]];
    });
  await bench.configure("raasta.zoom", 150);
  await bench.configure("raasta.fontFamily", "Georgia");
  await expect.poll(size).toEqual([24, "Georgia"]);
  await bench.configure("raasta.fontFamily", "");
  await expect.poll(size).toEqual([24, "Vazirmatn"]);
  await bench.configure("raasta.interfaceLanguage", "fa");
  await expect(view.root).toHaveAttribute("lang", "fa");
  expect(await place()).toBeCloseTo(0.5, 1);
});

test("changing the look keeps the same part of a long document at the top", async ({ openFolder }) => {
  const parts: string[] = [];
  for (let i = 1; i <= 30; i++) {
    parts.push(`## Part ${i}\n\nText ${i}.\n`);
    // Images keep their size when the text grows, so the parts of the document grow unevenly.
    if (i % 3 === 0) parts.push("![Picture](tall.png)\n");
    if (i % 5 === 0)
      parts.push("```js\n" + Array.from({ length: 25 }, (_, k) => `const x${k} = ${k};`).join("\n") + "\n```\n");
  }
  const bench = await openFolder({
    files: { "a.md": parts.join("\n"), "tall.png": tallPicture() },
  });
  const view = await openPreview(bench, "a.md");
  const scroller = view.frame.locator(".rst-preview");
  const images = view.frame.locator(".rst-content img");
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect
    .poll(() =>
      images.evaluateAll((imgs) => imgs.length > 0 && imgs.every((i) => (i as HTMLImageElement).naturalHeight > 0)),
    )
    .toBe(true);
  const place = () =>
    scroller.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const blocks = [...el.querySelectorAll<HTMLElement>("[data-source-line]")];
      const above = blocks.filter((b) => b.getBoundingClientRect().top <= top + 1);
      const block = above.reduce((best, b) =>
        b.getBoundingClientRect().top >= best.getBoundingClientRect().top ? b : best,
      );
      const rect = block.getBoundingClientRect();
      return { line: block.getAttribute("data-source-line"), fraction: +((top - rect.top) / rect.height).toFixed(2) };
    });

  for (const [key, value] of [
    ["raasta.lineSpacing", 1.5],
    ["raasta.zoom", 160],
    ["raasta.zoom", 70],
  ] as const) {
    await bench.configure("raasta.zoom", 100);
    await bench.configure("raasta.lineSpacing", 0.8);
    await waitForView(view, 100, 0.8);
    await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight * 0.2));
    const before = await place();
    await bench.configure(key, value);
    await waitForView(view, key === "raasta.zoom" ? value : 100, key === "raasta.lineSpacing" ? value : 0.8);
    const after = await place();
    expect(after.line).toBe(before.line);
    expect(Math.abs(after.fraction - before.fraction)).toBeLessThan(0.1);
  }
});

test("changing editor.fontSize keeps the reading position inside a table row", async ({ openFolder }) => {
  const rows = Array.from({ length: 100 }, (_, i) => `| Item ${i} | ${i} |`).join("\n");
  const bench = await openFolder({
    files: { "a.md": `| Item | Count |\n| --- | --- |\n${rows}\n` },
    settings: { "editor.fontSize": 14, "raasta.zoom": 125 },
  });
  const view = await openPreview(bench, "a.md");
  const row = view.frame.locator("tbody tr").nth(45);
  const size = () => view.frame.locator(".rst-content").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const initial = await size();
  await row.evaluate((el) => {
    el.scrollIntoView({ block: "start" });
    el.closest(".rst-preview")!.scrollTop += el.getBoundingClientRect().height / 2;
  });
  for (const fontSize of [24, 14]) {
    await bench.configure("editor.fontSize", fontSize);
    await expect.poll(size).toBeCloseTo((initial * fontSize) / 14, 1);
    const fraction = await row.evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      return (el.closest(".rst-preview")!.getBoundingClientRect().top - top) / height;
    });
    expect(fraction).toBeCloseTo(0.5, 1);
  }
});

test("zooming from a gap between blocks keeps the next heading in view", async ({ openFolder }) => {
  const paragraph =
    "This paragraph has enough words to wrap onto extra lines when the preview zooms in from 100% to 160%, pushing its bottom further down.";
  const parts = Array.from({ length: 25 }, (_, i) => `## Section ${i + 1}\n\n${paragraph}\n`).join("\n");
  const bench = await openFolder({ files: { "a.md": parts } });
  const view = await openPreview(bench, "a.md");
  const scroller = view.frame.locator(".rst-preview");
  await waitForView(view, 100, 0.8);

  // Place the top of the viewport in the gap just above Section 10.
  const gapOffset = await scroller.evaluate((el) => {
    const heading = [...el.querySelectorAll<HTMLElement>("h2")].find((h) => h.textContent?.trim() === "Section 10")!;
    const prev = heading.previousElementSibling as HTMLElement;
    const base = el.scrollTop - el.getBoundingClientRect().top;
    const prevBottom = prev.getBoundingClientRect().bottom + base;
    const headingTop = heading.getBoundingClientRect().top + base;
    el.scrollTop = prevBottom + (headingTop - prevBottom) * 0.7;
    const top = el.getBoundingClientRect().top;
    return {
      prevBottom: prev.getBoundingClientRect().bottom - top,
      headingTop: heading.getBoundingClientRect().top - top,
    };
  });
  expect(gapOffset.prevBottom).toBeLessThan(0);
  expect(gapOffset.headingTop).toBeGreaterThan(0);

  await bench.configure("raasta.zoom", 160);
  await waitForView(view, 160, 0.8);

  const after = await scroller.evaluate((el) => {
    const heading = [...el.querySelectorAll<HTMLElement>("h2")].find((h) => h.textContent?.trim() === "Section 10")!;
    const prev = heading.previousElementSibling as HTMLElement;
    const top = el.getBoundingClientRect().top;
    const prevBottom = prev.getBoundingClientRect().bottom - top;
    const headingTop = heading.getBoundingClientRect().top - top;
    return { prevBottom, headingTop, fraction: -prevBottom / (headingTop - prevBottom) };
  });
  expect(after.prevBottom).toBeLessThanOrEqual(1);
  expect(after.headingTop).toBeGreaterThan(0);
  expect(after.fraction).toBeCloseTo(0.7, 1);
});

test("links scroll to headings and footnotes, and open other files as a preview too", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "a.md": `[jump](#part-60) [هدف](#%D8%A8%D8%AE%D8%B4-%DB%B2) [other](docs/b.md) [bad](../../../etc/hostname) note[^n]\n\n${LONG}\n## بخش ۲\n\n[^n]: The note\n`,
      "docs/b.md": "# B\n",
    },
  });
  const view = await openPreview(bench, "a.md");
  const link = (name: string) => view.frame.locator(".rst-content a", { hasText: name }).first().dispatchEvent("click");
  const isShown = (text: string) => expect(view.frame.getByText(text, { exact: true })).toBeInViewport();
  await link("jump");
  await isShown("Part 60");
  await link("هدف");
  await isShown("بخش ۲");
  await view.frame.locator(".rst-preview").evaluate((el) => (el.scrollTop = 0));
  await view.frame.locator("sup a").dispatchEvent("click");
  await expect(view.frame.locator(".footnotes li")).toBeInViewport();
  await link("bad");
  await expect(bench.page.locator(".notification-list-item-message").first()).toContainText("can't open this link");
  expect(await bench.tabCount()).toBe(1);
  await link("other");
  await expect.poll(() => bench.document("docs/b.md")).toMatchObject({ text: "# B\n" });
  await expect.poll(() => bench.tab()).toBe(PREVIEW);
});

test("links scroll to a heading of another file, just opened or open already", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "a.md": `[first](b.md#part-60) [دوم](b.md#%D8%A8%D8%AE%D8%B4-%DB%B2) [self](a.md#part-40) [none](b.md#missing)\n\n${LONG}`,
      "b.md": `${LONG}\n## بخش ۲\n\n${LONG.replaceAll("Part", "More")}`,
    },
  });
  const a = await openPreview(bench, "a.md");
  const link = (name: string) => a.frame.locator(".rst-content a", { hasText: name }).dispatchEvent("click");
  await link("first");
  await expect.poll(() => bench.tabCount()).toBe(2);
  await expect.poll(async () => (await bench.view()).frame === a.frame).toBe(false);
  const b = await bench.view();
  await expect.poll(() => topOf(b, "Part 60")).toBeLessThan(40);
  await openPreview(bench, "a.md");
  await link("دوم");
  await expect.poll(() => topOf(b, "بخش ۲")).toBeLessThan(40);
  expect(await bench.tabCount()).toBe(2);
  await openPreview(bench, "a.md");
  await link("none");
  await expect.poll(async () => (await bench.view()).frame === b.frame).toBe(true);
  // The page hears of the heading only after it is shown.
  await bench.page.waitForTimeout(300);
  expect(await topOf(b, "بخش ۲")).toBeLessThan(40);
  await openPreview(bench, "a.md");
  await link("self");
  await expect.poll(() => topOf(a, "Part 40")).toBeLessThan(40);
});

test("the diagram style follows VS Code settings without editing the document", async ({ openFolder }) => {
  const files = { "a.md": "```mermaid\nflowchart LR\n A[Start] --> B[Finish]\n```\n" };
  const bench = await openFolder({ files, settings: { "raasta.mermaidStyle": "classic" } });
  const view = await openPreview(bench, "a.md");
  const svg = view.frame.locator(".rst-mermaid svg");
  await expect(svg).toContainText("Finish");
  const background = () => svg.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"));
  const classic = await background();
  await bench.configure("raasta.mermaidStyle", "neo");
  await expect.poll(background).not.toBe(classic);
  await bench.configure("raasta.mermaidStyle", "classic");
  await expect.poll(background).toBe(classic);
});

test("images from the workspace and diagrams show", async ({ openFolder }) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"/>';
  const files = { "docs/a.md": "![x](../img/a%20b.svg)\n\n```mermaid\ngraph TD; A-->B\n```\n", "img/a b.svg": svg };
  const view = await openPreview(await openFolder({ files }), "docs/a.md");
  const image = view.frame.locator(".rst-content img");
  await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(7);
  await expect(view.frame.locator(".rst-mermaid svg")).toBeVisible();
});

test("switching between editor and preview keeps the tab and what was just typed", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "text\n" } });
  const editor = await bench.open("a.md");
  await editor.caret("text");
  await bench.page.keyboard.type("new ");
  await bench.command("raasta.openPreview");
  await expect.poll(() => bench.tab()).toBe(PREVIEW);
  await expect((await bench.view()).frame.locator(".rst-content p")).toHaveText("new text");
  for (const label of ["Open in Raasta", "Open in Text Editor"])
    await expect(bench.page.locator(`.editor-actions [aria-label^="${label}"]`)).toBeVisible();
  await bench.command("raasta.openInRaasta");
  await expect.poll(() => bench.tab()).toBe("raasta.editor");
  await bench.command("raasta.openPreview");
  await expect.poll(() => bench.tab()).toBe(PREVIEW);
  await bench.command("raasta.openInTextEditor");
  await expect.poll(() => bench.tab()).toBe("text");
  expect(await bench.tabCount()).toBe(1);
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: "new text\n", dirty: true });
});

test("code in the document never runs, and the CSP holds", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "a.mdx":
        '{(globalThis.ran = 1)}\n\n<img src="x" onError="globalThis.ran = 2" />\n\n<script>globalThis.ran = 3</script>\n\n$x^2$\n\nEnd\n',
    },
  });
  const refused: string[] = [];
  bench.page.on("console", (m) => void (/Content Security Policy/i.test(m.text()) && refused.push(m.text())));
  const view = await openPreview(bench, "a.mdx");
  await expect(view.frame.getByText("End")).toBeVisible();
  await bench.page.waitForTimeout(300);
  expect(await view.frame.evaluate(() => "ran" in window)).toBe(false);
  expect(refused).toEqual([]);
});

test("the outline follows rendered headings, edits and scrolling", async ({ openFolder }) => {
  const text = "# Guide\r\n\r\n## my_func\r\n\r\n###### Details\r\n\r\n" + LONG + "\n## Part 1\n\n" + LONG;
  const bench = await openFolder({ files: { "guide.mdx": text } });
  const view = await openPreview(bench, "guide.mdx");
  const panel = view.frame.getByRole("navigation");
  await expect(panel).toBeHidden();
  const toggle = view.frame.getByRole("button", { name: "Outline", exact: true });
  await toggle.press("Enter");
  const branch = panel.getByRole("button", { name: "Toggle subsections of my_func" });
  await branch.press("Space");
  await expect(panel.getByText("Details")).toBeHidden();
  await bench.edit("guide.mdx", 0, 7, " updated");
  await expect(panel.getByText("Guide updated")).toBeVisible();
  await expect(branch).toHaveAttribute("aria-expanded", "false");
  await branch.click();
  await expect(panel.getByText("Details")).toBeVisible();
  const duplicate = panel.getByRole("button", { name: "Part 1", exact: true }).nth(1);
  await duplicate.click();
  await expect(duplicate).toHaveAttribute("aria-current", "location");
  await expect
    .poll(() =>
      view.frame
        .getByRole("heading", { name: "Part 1", exact: true })
        .nth(1)
        .evaluate((el) => Math.abs(el.getBoundingClientRect().top)),
    )
    .toBeLessThan(40);
  await view.frame.locator(".rst-preview").evaluate((el) => (el.scrollTop = 0));
  await expect(panel.getByText("Guide updated")).toHaveAttribute("aria-current", "location");
  await toggle.click();
  await bench.configure("raasta.preview.showOutline", true);
  await expect(panel).toBeVisible();
  await bench.configure("raasta.preview.showOutline", false);
  await expect(panel).toBeHidden();
});

test("a narrow preview dismisses the outline on navigation and Escape", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "guide.md": readFileSync(new URL("../../../fixtures/bidi-basics.mdx", import.meta.url), "utf8") + "\n\n" + LONG,
    },
    settings: { "raasta.preview.showOutline": true, "raasta.interfaceLanguage": "fa" },
  });
  const view = await openPreview(bench, "guide.md");
  const session = await bench.page.context().newCDPSession(bench.page);
  const resize = (width: number) =>
    session.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  try {
    await resize(740);
    const panel = view.frame.getByRole("navigation");
    await expect(view.frame.locator(".rst-outline")).toHaveCSS("position", "absolute");
    await expect(panel).toHaveAttribute("dir", "rtl");
    await expect(panel.locator("button[dir]").first()).toHaveCSS("direction", "rtl");
    const mixed = view.frame.getByRole("heading", { name: /^Installation/ });
    await expect(panel.getByText(/^Installation/)).toHaveCSS(
      "direction",
      await mixed.evaluate((el) => getComputedStyle(el).direction),
    );
    await expect(panel.getByText("Part 30", { exact: true })).toHaveCSS("direction", "ltr");
    await panel.getByText("Part 30", { exact: true }).press("Enter");
    await expect(panel).toBeHidden();
    await expect.poll(() => topOf(view, "Part 30")).toBeLessThan(40);
    const toggle = view.frame.locator(".rst-outline-toggle");
    await toggle.press("Enter");
    await expect(panel).toBeVisible();
    await bench.page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
  } finally {
    await resize(1440);
    await session.detach();
  }
});
