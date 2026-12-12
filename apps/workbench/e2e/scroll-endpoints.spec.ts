import { expect, test, type Locator } from "@playwright/test";
import { loadText, openWorkbench } from "./utils";

const scroll = (pane: Locator, end: boolean) =>
  pane.evaluate((el, end) => {
    el.scrollTop = end ? el.scrollHeight : 0;
  }, end);
const distance = (pane: Locator, end: boolean) =>
  pane.evaluate((el, end) => Math.abs(end ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop), end);

for (const leader of ["source", "preview"]) {
  test(`split follows the exact bottom and top of the ${leader} with unequal table heights`, async ({ page }) => {
    await openWorkbench(page, { mode: "split", fixture: "tables-mixed", width: 1160, params: { height: "400px" } });
    const source = page.locator(".cm-scroller");
    const preview = page.locator(".rst-split-preview .rst-preview");
    const [from, to] = leader === "source" ? [source, preview] : [preview, source];
    await expect(preview.locator("table").last()).toBeAttached();
    for (const pane of [source, preview]) expect(await distance(pane, true)).toBeGreaterThan(400);
    for (const end of [true, false]) {
      await scroll(from, end);
      await expect.poll(() => distance(to, end)).toBeLessThanOrEqual(1);
      await expect.poll(() => distance(from, end)).toBeLessThanOrEqual(1);
    }
  });
}

test("disabled scroll sync leaves the other pane still, including at the bottom", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 1160, params: { height: "400px", "f.scrollSync": "0" } });
  await loadText(page, "# Section\n\nSome text.\n\n".repeat(60));
  const preview = page.locator(".rst-split-preview .rst-preview");
  await expect(preview.locator("h1")).toHaveCount(60);
  await scroll(page.locator(".cm-scroller"), true);
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
  expect(await distance(preview, false)).toBe(0);
});

test("the preview stays at the end through delayed rendering and releases on manual scroll", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 1160, params: { height: "400px" } });
  const preview = page.locator(".rst-split-preview .rst-preview");
  const source = page.locator(".cm-scroller");
  const content = Array.from(
    { length: 90 },
    (_, i) => `## Section ${i}\n\nThis is an example paragraph to make the preview taller than the source.`,
  ).join("\n\n");
  await loadText(page, content);
  await scroll(source, true);
  await expect(preview.locator("h2")).toHaveCount(90);
  await expect.poll(() => distance(preview, true)).toBeLessThanOrEqual(1);
  await preview
    .locator("p")
    .last()
    .evaluate((el) => (el.style.height = "500px"));
  await expect.poll(() => distance(preview, true)).toBeLessThanOrEqual(1);
  await scroll(preview, false);
  await expect.poll(() => distance(preview, false)).toBeLessThanOrEqual(1);
  await preview
    .locator("p")
    .last()
    .evaluate((el) => (el.style.height = "700px"));
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
  expect(await distance(preview, false)).toBe(0);
});
