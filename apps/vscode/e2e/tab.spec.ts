import { expect, test } from "./harness.js";

const FILES = {
  "text.md": "one\n\ntwo\n",
  "code.md": "```js\n  one\n```\n",
  "quote.md": "> - one\n> - two\n",
};

for (const mode of ["split", "wysiwyg"] as const) {
  test(`Tab and Shift+Tab stay in the text (${mode})`, async ({ openFolder }) => {
    const bench = await openFolder({ files: FILES });
    const view = await bench.open("text.md");
    await view.setMode(mode);
    await view.caret("two", "after");
    const inText = () => view.frame.evaluate(() => !!document.activeElement?.matches(".cm-content, .ProseMirror"));
    const saved = async (name: keyof typeof FILES) => (await bench.document(name))?.text;

    await bench.page.keyboard.press("Tab");
    await bench.page.keyboard.type("x");
    await expect.poll(() => saved("text.md")).toBe(mode === "split" ? "one\n\ntwo  x\n" : "one\n\ntwox\n");
    await bench.page.keyboard.press("Shift+Tab");
    expect(await inText()).toBe(true);

    await bench.page.keyboard.press("Escape");
    await bench.page.keyboard.press("Tab");
    expect(await inText()).toBe(false);
  });
}

test("Tab and Shift+Tab change code and quoted lists in source mode", async ({ openFolder }) => {
  const bench = await openFolder({ files: FILES });
  const code = await bench.open("code.md");
  await code.setMode("split");
  await code.caret("one", "after");
  await bench.page.keyboard.press("Shift+Tab");
  await expect.poll(async () => (await bench.document("code.md"))?.text).toBe("```js\none\n```\n");

  const quote = await bench.open("quote.md");
  await quote.caret("two", "after");
  await bench.page.keyboard.press("Tab");
  await expect.poll(async () => (await bench.document("quote.md"))?.text).toBe("> - one\n>   - two\n");
  await bench.page.keyboard.press("Shift+Tab");
  await expect.poll(async () => (await bench.document("quote.md"))?.text).toBe(FILES["quote.md"]);
});
