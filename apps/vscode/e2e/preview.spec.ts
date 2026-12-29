import { expect, test, type EditorView, type Workbench } from "./harness.js";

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
