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

const UNWRAPPED = `${Array.from({ length: 150 }, () => "word ".repeat(130)).join("\n\n")}\n`;

const scrollerOffset = (view: EditorView) =>
  view.frame.locator(".cm-scroller").evaluate((el) => ({
    left: Math.round(el.scrollLeft),
    top: Math.round(el.scrollTop),
  }));

const waitFrames = (view: EditorView, count = 6) =>
  view.frame.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    count,
  );

const watchViewMessage = (view: EditorView, expected: Record<string, unknown>) =>
  view.frame.evaluate((match) => {
    const win = window as unknown as Record<string, unknown>;
    win.__raastaViewMatched = false;
    const onMessage = ({ data }: MessageEvent<{ type?: string; view?: Record<string, unknown> }>) => {
      if (data?.type !== "view" || !data.view) return;
      if (Object.entries(match).every(([key, value]) => data.view![key] === value)) {
        win.__raastaViewMatched = true;
        window.removeEventListener("message", onMessage);
      }
    };
    window.addEventListener("message", onMessage);
  }, expected);

const waitForViewMessage = async (view: EditorView) => {
  await expect
    .poll(() => view.frame.evaluate(() => Boolean((window as unknown as Record<string, unknown>).__raastaViewMatched)))
    .toBe(true);
  await waitFrames(view);
};

test("unwrapped source keeps horizontal and vertical scroll when preferences change in source and split", async ({
  openFolder,
}) => {
  const bench = await openFolder({
    files: { "a.md": UNWRAPPED },
    settings: { "raasta.startMode": "source", "raasta.wordWrap": false, "raasta.smartPairs": true },
  });
  const view = await bench.open("a.md");

  for (const mode of ["source", "split"] as const) {
    if (mode === "split") {
      await view.setMode("split");
      await watchViewMessage(view, { smartPairs: true, spellcheck: false, justifyParagraphs: false });
      await Promise.all([
        bench.configure("raasta.smartPairs", true),
        bench.configure("raasta.spellcheck", false),
        bench.configure("raasta.justifyParagraphs", false),
      ]);
      await waitForViewMessage(view);
    }

    await expect
      .poll(async () => {
        await view.frame.locator(".cm-scroller").evaluate((el) => el.scrollTo(1900, 2200));
        return scrollerOffset(view);
      })
      .toEqual({ left: 1900, top: 2200 });
    await waitFrames(view);
    const before = await scrollerOffset(view);
    expect(before.left).toBe(1900);
    expect(before.top).toBe(2200);

    await watchViewMessage(view, { smartPairs: false });
    await bench.configure("raasta.smartPairs", false);
    await waitForViewMessage(view);
    const afterSmartPairs = await scrollerOffset(view);
    expect(Math.abs(afterSmartPairs.left - before.left)).toBeLessThan(20);
    expect(Math.abs(afterSmartPairs.top - before.top)).toBeLessThan(20);

    await watchViewMessage(view, { spellcheck: true, justifyParagraphs: true });
    await Promise.all([bench.configure("raasta.spellcheck", true), bench.configure("raasta.justifyParagraphs", true)]);
    await expect(view.frame.locator(".cm-content")).toHaveAttribute("spellcheck", "true");
    if (mode === "split") {
      await expect(view.frame.locator(".rst-content p").first()).toHaveCSS("text-align", "justify");
    }
    await waitForViewMessage(view);
    const afterRapid = await scrollerOffset(view);
    expect(Math.abs(afterRapid.left - before.left)).toBeLessThan(20);
    expect(Math.abs(afterRapid.top - before.top)).toBeLessThan(20);

    await view.frame.locator(".cm-scroller").evaluate((el) => el.scrollTo(900, 1100));
    await waitFrames(view);
    expect(await scrollerOffset(view)).toEqual({ left: 900, top: 1100 });
  }

  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});
