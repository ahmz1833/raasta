import { expect, test } from "./harness.js";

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
