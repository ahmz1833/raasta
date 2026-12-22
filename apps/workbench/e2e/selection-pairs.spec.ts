import { expect, test } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench, pressChar } from "./utils";

const word = "می‌روم";

for (const mode of ["wysiwyg", "source"] as const) {
  for (const [open, close] of [
    ["`", "`"],
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
    ['"', '"'],
    ["'", "'"],
    ["«", "»"],
    ["“", "”"],
    ["‘", "’"],
  ] as const) {
    test(`${mode} wraps selected RTL text with ${open}${close} and undoes in one step`, async ({ page }) => {
      await openWorkbench(page, { mode });
      await loadText(page, word);
      await focusEnd(page, mode);
      await page.keyboard.press("ControlOrMeta+a");
      await pressChar(page, open);
      if (mode === "wysiwyg") {
        const paragraph = page.locator(`${SEL.wysiwyg} p`);
        if (open === "`") await expect(paragraph.locator("code")).toHaveText(word);
        else await expect(paragraph).toHaveText(open + word + close);
      } else {
        expect(await getValue(page)).toBe(open + word + close);
      }
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(word);
      await page.keyboard.press("ControlOrMeta+z");
      expect((await getValue(page)).trim()).toBe(word);
    });
  }

  test(`${mode} wraps a partial backward selection without moving the surrounding text`, async ({ page }) => {
    await openWorkbench(page, { mode });
    await loadText(page, "Use npm now");
    await focusEnd(page, mode);
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.type("(");
    await page.keyboard.type("`");
    expect((await getValue(page)).trim()).toBe("Use (`npm`) now");
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("npm");
    await page.keyboard.press("Shift+ArrowLeft");
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(mode === "wysiwyg" ? "(npm" : "`npm");
  });

  test(`${mode} respects disabled smart pairs over a selection`, async ({ page }) => {
    await openWorkbench(page, { mode, params: { "f.smartPairs": "0" } });
    await loadText(page, word);
    await focusEnd(page, mode);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("(");
    expect((await getValue(page)).trim()).toBe("(");
  });
}

test("a source selection containing backticks gets a longer inline delimiter", async ({ page }) => {
  await openWorkbench(page, { mode: "source" });
  await loadText(page, "a`b");
  await focusEnd(page, "source");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("`");
  expect(await getValue(page)).toBe("``a`b``");
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("a`b");
});
