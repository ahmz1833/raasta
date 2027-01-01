import { expect, test } from "@playwright/test";
import { loadText, openWorkbench, SEL } from "./utils";

for (const width of [960, 420]) {
  test(`the visual outline leaves room for writing at ${width}px`, async ({ page }) => {
    await openWorkbench(page, { preset: "typora", mode: "wysiwyg", width, fixture: "bidi-basics" });
    const outline = page.locator(".rst-outline");
    await expect(outline).toBeVisible();
    const panel = (await outline.boundingBox())!;
    const surface = (await page.locator(".rst-wysiwyg").boundingBox())!;
    expect(
      panel.x >= surface.x + surface.width || panel.x + panel.width <= surface.x || panel.y + panel.height <= surface.y,
    ).toBe(true);
    await outline.getByText(/^Installation/).click();
    await expect(page.locator(SEL.wysiwyg)).toBeFocused();
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest("h2")?.textContent))
      .toMatch(/^Installation/);
    await outline.locator("button.rst-outline-toggle").press("Enter");
    await expect(outline.locator(".rst-outline-list")).toBeHidden();
  });
}

test("the outline jumps within the visible split preview", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 480, params: { "c.outline": "true" } });
  await loadText(page, Array.from({ length: 60 }, (_, i) => "## Section " + i + "\n\nText\n").join("\n"));
  await page.locator('[data-split-tab="preview"]').click();
  await page.locator(".rst-outline").getByText("Section 35", { exact: true }).click();
  await expect(page.locator(SEL.preview + " h2").nth(35)).toBeInViewport();
});
