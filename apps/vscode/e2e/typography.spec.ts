import { expect, test, type EditorView } from "./harness.js";

const files = { "a.md": "یک متن with Latin and `code`.\n" };

test("source follows the VS Code editor font and prose uses Vazirmatn for Persian letters", async ({ openFolder }) => {
  const bench = await openFolder({
    files,
    settings: { "raasta.startMode": "split", "editor.fontFamily": "Consolas" },
  });
  const view = await bench.open("a.md");
  const source = view.frame.locator(".cm-line").first();
  await expect(source).toHaveCSS("font-family", /^Consolas\b/);
  const defaults = async (selector: string) => {
    const fonts = await view.frame
      .locator(selector)
      .first()
      .evaluate(async (p) => {
        const { fontFamily } = getComputedStyle(p);
        const usesVazirmatn = async (sample: string) =>
          (await document.fonts.load(`16px ${fontFamily}`, sample)).some((font) => font.family === "Vazirmatn");
        const probe = document.createElement("span");
        probe.style.fontFamily = "Vazirmatn, var(--vscode-font-family)";
        document.body.append(probe);
        const expected = getComputedStyle(probe).fontFamily;
        probe.remove();
        return {
          followsTheme: fontFamily.startsWith(expected),
          persian: await usesVazirmatn("یک"),
          latin: await usesVazirmatn("a "),
        };
      });
    expect(fonts).toEqual({ followsTheme: true, persian: true, latin: false });
  };
  await defaults(".rst-content p");
  await bench.configure("editor.fontFamily", "Georgia");
  await expect(source).toHaveCSS("font-family", /^Georgia\b/);
  await view.setMode("wysiwyg");
  await defaults(".ProseMirror p");
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

test("source, code and prose fonts change independently and reset in open views", async ({ openFolder }) => {
  const bench = await openFolder({
    files,
    settings: { "raasta.startMode": "split", "editor.fontFamily": "Consolas", "raasta.codeFontFamily": "Courier" },
  });
  const view = await bench.open("a.md");
  const source = view.frame.locator(".cm-line").first();
  const preview = view.frame.locator(".rst-content p");
  await expect(source).toHaveCSS("font-family", /^Courier\b/);
  await bench.configure("raasta.sourceFontFamily", "Verdana");
  await bench.configure("raasta.fontFamily", "Georgia");
  await expect(preview).toHaveCSS("font-family", /^Georgia\b/);
  await expect(preview.locator("code")).toHaveCSS("font-family", /^Courier\b/);
  await expect(source).toHaveCSS("font-family", /^Verdana\b/);
  await view.setMode("source");
  await expect(source).toHaveCSS("font-family", /^Verdana\b/);
  await bench.configure("raasta.sourceFontFamily", "");
  await expect(source).toHaveCSS("font-family", /^Courier\b/);
  await bench.configure("raasta.codeFontFamily", "");
  await expect(source).toHaveCSS("font-family", /^Consolas\b/);
  await view.setMode("wysiwyg");
  const paragraph = view.frame.locator(".ProseMirror p");
  await expect(paragraph).toHaveCSS("font-family", /^Georgia\b/);
  await bench.configure("raasta.fontFamily", "");
  await expect(paragraph).toHaveCSS("font-family", /^Vazirmatn\b/);
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

test("justification applies to rendered paragraphs and leaves Markdown source alone", async ({ openFolder }) => {
  const bench = await openFolder({
    files,
    settings: { "raasta.startMode": "split", "raasta.justifyParagraphs": true },
  });
  const view = await bench.open("a.md");
  const preview = view.frame.locator(".rst-content p");
  await expect(preview).toHaveCSS("text-align", "justify");
  await expect(view.frame.locator(".cm-line").first()).not.toHaveCSS("text-align", "justify");
  await bench.configure("raasta.justifyParagraphs", false);
  await expect(preview).not.toHaveCSS("text-align", "justify");
  await view.setMode("wysiwyg");
  const paragraph = view.frame.locator(".ProseMirror p");
  await bench.configure("raasta.justifyParagraphs", true);
  await expect(paragraph).toHaveCSS("text-align", "justify");
  await bench.command("raasta.openPreview");
  await expect.poll(() => bench.tab()).toBe("raasta.preview");
  const standalone = (await bench.view()).frame.locator(".rst-content p");
  await expect(standalone).toHaveCSS("text-align", "justify");
  await bench.configure("raasta.justifyParagraphs", false);
  await expect(standalone).not.toHaveCSS("text-align", "justify");
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

const PARAGRAPH =
  "This paragraph has enough words to wrap across multiple lines in the split preview so toggling paragraph justification reflows the text layout.";
const LONG_SPLIT = Array.from({ length: 60 }, (_, i) => `## Part ${i + 1}\n\n${PARAGRAPH} (${i + 1})\n`).join("\n");

/** Heading nearest to the top of the preview viewport, and its pixel offset from the viewport top. */
const previewTopHeading = (view: EditorView) =>
  view.frame.locator(".rst-preview").evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const headings = [...el.querySelectorAll<HTMLElement>("h2")];
    const best = headings.reduce((a, b) =>
      Math.abs(b.getBoundingClientRect().top - top) < Math.abs(a.getBoundingClientRect().top - top) ? b : a,
    );
    return { text: best.textContent?.trim() ?? "", offset: Math.round(best.getBoundingClientRect().top - top) };
  });

/** Source line nearest to the top of the CodeMirror viewport. */
const sourceTopHeading = (view: EditorView) =>
  view.frame.locator(".cm-scroller").evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const lines = [...el.querySelectorAll<HTMLElement>(".cm-line")].filter((l) =>
      /^## Part \d+$/.test(l.textContent?.trim() ?? ""),
    );
    const best = lines.reduce((a, b) =>
      Math.abs(b.getBoundingClientRect().top - top) < Math.abs(a.getBoundingClientRect().top - top) ? b : a,
    );
    return { text: best.textContent?.trim() ?? "", offset: Math.round(best.getBoundingClientRect().top - top) };
  });

test("split mode keeps independent scroll positions when preferences change with scroll sync off", async ({
  openFolder,
}) => {
  const bench = await openFolder({
    files: { "a.md": LONG_SPLIT },
    settings: { "raasta.startMode": "split", "raasta.scrollSync": false },
  });
  const view = await bench.open("a.md");
  const source = view.frame.locator(".cm-scroller");
  const preview = view.frame.locator(".rst-preview");

  // Scroll source to Part 15 and preview independently to Part 40.
  await source.evaluate((el) => {
    const total = el.scrollHeight - el.clientHeight;
    el.scrollTop = Math.round(total * 0.25);
  });
  await preview.evaluate((el) => {
    const heading = [...el.querySelectorAll<HTMLElement>("h2")].find((h) => h.textContent?.trim() === "Part 40")!;
    el.scrollTop += heading.getBoundingClientRect().top - el.getBoundingClientRect().top;
  });
  await expect.poll(() => previewTopHeading(view)).toMatchObject({ text: "Part 40" });
  const initialSource = await sourceTopHeading(view);
  const initialPreview = await previewTopHeading(view);
  expect(initialSource.text).not.toBe("## Part 1");
  expect(initialSource.text).not.toBe("## Part 40");

  const assertKeptPlace = async () => {
    const curSource = await sourceTopHeading(view);
    const curPreview = await previewTopHeading(view);
    expect(curSource.text).toBe(initialSource.text);
    expect(Math.abs(curSource.offset - initialSource.offset)).toBeLessThan(20);
    expect(curPreview.text).toBe(initialPreview.text);
    expect(Math.abs(curPreview.offset - initialPreview.offset)).toBeLessThan(20);
  };

  await bench.configure("raasta.smartPairs", false);
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  await bench.configure("raasta.spellcheck", true);
  await expect(view.frame.locator(".cm-content")).toHaveAttribute("spellcheck", "true");
  await bench.page.waitForTimeout(250);
  await assertKeptPlace();

  await bench.configure("raasta.highlightActiveLine", false);
  await expect(view.frame.locator(".cm-activeLine")).toHaveCount(0);
  await bench.page.waitForTimeout(250);
  await assertKeptPlace();

  await bench.configure("raasta.justifyParagraphs", true);
  await expect(view.frame.locator(".rst-content p").first()).toHaveCSS("text-align", "justify");
  await bench.page.waitForTimeout(250);
  await assertKeptPlace();

  await bench.configure("raasta.justifyParagraphs", false);
  await expect(view.frame.locator(".rst-content p").first()).not.toHaveCSS("text-align", "justify");
  await bench.page.waitForTimeout(250);
  await assertKeptPlace();

  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

test("split mode keeps both panes in place without sync feedback when preferences change with scroll sync on", async ({
  openFolder,
}) => {
  const bench = await openFolder({
    files: { "a.md": LONG_SPLIT },
    settings: { "raasta.startMode": "split", "raasta.scrollSync": true },
  });
  const view = await bench.open("a.md");
  const preview = view.frame.locator(".rst-preview");
  const source = view.frame.locator(".cm-scroller");

  await preview.evaluate((el) => {
    const heading = [...el.querySelectorAll<HTMLElement>("h2")].find((h) => h.textContent?.trim() === "Part 35")!;
    el.scrollTop += heading.getBoundingClientRect().top - el.getBoundingClientRect().top;
  });
  await expect.poll(() => previewTopHeading(view)).toMatchObject({ text: "Part 35" });
  await expect.poll(() => sourceTopHeading(view)).toMatchObject({ text: "## Part 35" });
  // Wait for scroll sync echo window to clear.
  await bench.page.waitForTimeout(250);
  const initialSource = await sourceTopHeading(view);
  const initialPreview = await previewTopHeading(view);

  const assertKeptPlace = async () => {
    const curPreview = await previewTopHeading(view);
    const curSource = await sourceTopHeading(view);
    expect(curPreview.text).toBe("Part 35");
    expect(Math.abs(curPreview.offset - initialPreview.offset)).toBeLessThan(20);
    expect(curSource.text).toBe("## Part 35");
    expect(Math.abs(curSource.offset - initialSource.offset)).toBeLessThan(20);
  };

  await bench.configure("raasta.smartPairs", false);
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  await bench.configure("raasta.spellcheck", true);
  await expect(view.frame.locator(".cm-content")).toHaveAttribute("spellcheck", "true");
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  await bench.configure("raasta.highlightActiveLine", false);
  await expect(view.frame.locator(".cm-activeLine")).toHaveCount(0);
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  await bench.configure("raasta.justifyParagraphs", true);
  await expect(view.frame.locator(".rst-content p").first()).toHaveCSS("text-align", "justify");
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  await bench.configure("raasta.justifyParagraphs", false);
  await expect(view.frame.locator(".rst-content p").first()).not.toHaveCSS("text-align", "justify");
  await bench.page.waitForTimeout(300);
  await assertKeptPlace();

  // Real user scroll sync must still work in both directions after settings updates.
  await preview.evaluate((el) => {
    const heading = [...el.querySelectorAll<HTMLElement>("h2")].find((h) => h.textContent?.trim() === "Part 15")!;
    el.scrollTop += heading.getBoundingClientRect().top - el.getBoundingClientRect().top;
  });
  await expect.poll(() => sourceTopHeading(view)).toMatchObject({ text: "## Part 15" });
  await bench.page.waitForTimeout(250);

  await source.evaluate((el) => {
    el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.8);
  });
  await expect.poll(() => previewTopHeading(view).then((h) => Number(h.text.replace("Part ", "")))).toBeGreaterThan(40);
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});
