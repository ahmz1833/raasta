import { expect, test, type Page } from "@playwright/test";
import { SEL, getValue, loadText, openWorkbench } from "./utils";

/** Every non-space character of the first text block with its place on the screen, left to right within a row. */
async function onScreen(page: Page, selector: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate((block) => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const chars: { c: string; x: number; y: number }[] = [];
      for (let node; (node = walker.nextNode() as Text | null); )
        for (let i = 0; i < node.data.length; i++) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + 1);
          const box = r.getBoundingClientRect();
          if (box.width > 0) chars.push({ c: node.data[i]!, x: box.left + box.width / 2, y: box.top });
        }
      return chars
        .sort((a, b) => a.x - b.x)
        .map((c) => c.c)
        .join("");
    });
}

const SURFACES = [
  ["wysiwyg", "wysiwyg", `${SEL.wysiwyg} p`],
  ["source", "source", SEL.sourceLine],
  ["preview", "split", `${SEL.preview} p`],
] as const;

for (const [name, mode, selector] of SURFACES)
  test(`symbols stay on their side of a word of the other direction: ${name}`, async ({ page }) => {
    await openWorkbench(page, { mode });
    for (const [text, expected] of [
      ["سلام و درود \\<div", "<div"],
      ["سلام و درود div>", "div>"],
      ["سلام سلام *.divar.cloud", "*.divar.cloud"],
      ["زبان C++ خوب است", "C++"],
      ["زبان **C#** خوب است", "C#"],
      ["دستور npm install --save را", "npm install --save"],
      ["here is the #سلام tag", "مالس#"],
      // Brackets open on the right in Persian text, whatever they contain. Text is unmirrored here.
      ["سلام (React) خوب", ")React("],
      ["سلام (C++) خوب", ")C++("],
      ["سلام «React» خوب", "»React«"],
      ["بخوان React. خوب", ".React"],
      ["here is another (سلام) in English", "(مالس)"],
    ] as const) {
      await loadText(page, `${text}\n`);
      await expect.poll(() => onScreen(page, selector), { message: text }).toContain(expected);
      expect(await getValue(page)).toBe(`${text}\n`);
    }
  });

test("typing a symbol next to a word shows it, and the caret, on the right side", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, "سلام و درود\n");
  await page.evaluate(() => window.__raasta.editor.focus());
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" div>");
  await expect.poll(() => onScreen(page, `${SEL.wysiwyg} p`)).toContain("div>");
  const caret = await page.locator(".rst-bidi-caret").boundingBox();
  const symbol = await page.locator(".rst-attached-ltr").boundingBox();
  expect(Math.abs(caret!.x - (symbol!.x + symbol!.width))).toBeLessThanOrEqual(3);
});

/** Caret X after a paint. Pure positions have no overlay, so the DOM selection is measured. */
async function caretX(page: Page): Promise<number> {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const drawn = [...document.querySelectorAll(".rst-bidi-caret, .cm-cursor-primary")].find(
      (el) => el.getBoundingClientRect().height > 0,
    );
    return (drawn ?? getSelection()!.getRangeAt(0)).getBoundingClientRect().left;
  });
}

const WORDS = {
  code: "سلام دنیای React Native و `const x` با عدد ۱۲۳ پایان",
  link: "hello big سلام دنیا and `code` then [متن لینک](/a) end",
  symbols: "سلام C++ و *.divar.cloud (React) و --save خوب",
  edge: "React Native یک کتابخانه است abc",
};

for (const mode of ["wysiwyg", "source"] as const)
  for (const [name, text] of Object.entries(WORDS))
    test(`Ctrl+arrows always move the way they point: ${mode}, ${name}`, async ({ page }) => {
      await openWorkbench(page, { mode });
      await loadText(page, `${text}\n`);
      const block = page.locator(mode === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine).first();
      const rtl = (await block.evaluate((el) => getComputedStyle(el).direction)) === "rtl";
      const word = process.platform === "darwin" ? "Alt" : "Control";
      for (const [from, key] of [
        ["Home", rtl ? "ArrowLeft" : "ArrowRight"],
        ["End", rtl ? "ArrowRight" : "ArrowLeft"],
      ] as const) {
        await page.evaluate(() => window.__raasta.editor.focus());
        await page.keyboard.press("ControlOrMeta+Home");
        await page.keyboard.press(from);
        const xs = [await caretX(page)];
        const box = (await block.boundingBox())!;
        const sign = key === "ArrowLeft" ? -1 : 1;
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press(`${word}+${key}`);
          xs.push(await caretX(page));
        }
        xs.forEach((x, i) => i && expect(sign * (x - xs[i - 1]!), `${key}: ${xs.map(Math.round)}`).toBeGreaterThan(-3));
        expect(sign * (xs.at(-1)! - xs[0]!), `${key}: ${xs.map(Math.round)}`).toBeGreaterThan(60);
        expect(xs.at(-1)!).toBeGreaterThan(box.x);
      }
    });

test("Ctrl+Shift+arrow extends word by word through mixed text", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, "سلام دنیای React خوب\n");
  await page.evaluate(() => window.__raasta.editor.focus());
  await page.keyboard.press("ControlOrMeta+Home");
  const word = process.platform === "darwin" ? "Alt" : "Control";
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(`${word}+Shift+ArrowLeft`);
    seen.push(await page.evaluate(() => getSelection()!.toString()));
  }
  expect(seen).toEqual(["سلام", "سلام دنیای", "سلام دنیای React", "سلام دنیای React خوب"]);
});
