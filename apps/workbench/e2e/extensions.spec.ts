import { expect, test, type Page } from "@playwright/test";
import { focusEnd, getValue, loadText, openWorkbench, SEL } from "./utils";

/* Browser extensions that fix page direction must not change the editor's own per-block direction. */

const TEXT = "سلام React دنیا\n\nHello world سلام\n";

const directions = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((blocks) =>
    blocks
      .filter((el) => el.textContent!.trim())
      .map((el) => {
        const { direction, textAlign } = getComputedStyle(el);
        return `${direction} ${textAlign}`;
      }),
  );

for (const mode of ["wysiwyg", "source"] as const) {
  const blocks = mode === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine;

  test(`${mode} keeps each block's direction when an extension forces one with CSS`, async ({ page }) => {
    await openWorkbench(page, { mode });
    await loadText(page, TEXT);
    // As "Auto RTL/LTR Switcher" does: mark the editable element, force every block inside it.
    await page.addStyleTag({
      content: `[data-auto-dir="rtl"], [data-auto-dir="rtl"] :is(p, div, li) {
        direction: rtl !important; text-align: right !important; unicode-bidi: isolate !important;
      }`,
    });
    await page.locator(SEL[mode]).evaluate((el) => el.setAttribute("data-auto-dir", "rtl"));
    expect(await directions(page, blocks)).toEqual(["rtl start", "ltr start"]);
  });
}

test("the preview keeps each block's direction when an extension forces one with CSS", async ({ page }) => {
  await openWorkbench(page, { mode: "split" });
  await loadText(page, TEXT);
  await expect(page.locator(`${SEL.preview} p`)).toHaveCount(2);
  await page.addStyleTag({ content: "body p { direction: rtl !important; }" });
  expect(await directions(page, `${SEL.preview} p`)).toEqual(["rtl start", "ltr start"]);
});

test("an extension that rewrites blocks after every change neither loops nor moves the caret", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, TEXT);
  await focusEnd(page, "wysiwyg");
  await page.evaluate(() => {
    const fix = () => {
      for (const p of document.querySelectorAll<HTMLElement>(".ProseMirror p")) {
        p.dir = "rtl";
        p.style.direction = "";
        p.style.direction = "rtl";
      }
    };
    const w = window as unknown as { __fixes: number };
    w.__fixes = 0;
    new MutationObserver(() => {
      w.__fixes++;
      fix();
    }).observe(document.body, { childList: true, subtree: true });
    fix();
  });
  await page.keyboard.type(" one two", { delay: 20 });
  expect((await getValue(page)).trim()).toBe(`${TEXT.trim()} one two`);
  expect(await directions(page, `${SEL.wysiwyg} p`)).toEqual(["rtl start", "ltr start"]);

  const settled = await page.evaluate(async () => {
    const w = window as unknown as { __fixes: number };
    const before = w.__fixes;
    await new Promise((resolve) => setTimeout(resolve, 300));
    return w.__fixes - before;
  });
  expect(settled).toBeLessThan(3);
});
