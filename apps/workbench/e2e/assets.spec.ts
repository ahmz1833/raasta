import { expect, test, type Page } from "@playwright/test";
import { SEL, TINY_PNG, dropFiles, expectValue, focusEnd, getValue, loggedEvents, openWorkbench, paste } from "./utils";

const IMAGE = { name: "تصویر-آزمایشی.png", type: "image/png", base64: TINY_PNG };
const UPLOADED = /!\[[^\]]*\]\(mock:\/\/uploads\/[^)\s]+\)/;

async function configure(page: Page, settings: Partial<{ latency: number; progressSteps: number; fail: boolean; maxSize: number }>) {
  await page.evaluate((s) => Object.assign(window.__raasta.assets.settings, s), settings);
}

for (const engine of ["wysiwyg", "source"] as const) {
  test.describe(`asset uploads — ${engine}`, () => {
    test.beforeEach(async ({ page }) => {
      await openWorkbench(page, { mode: engine, preset: "cms" });
      await focusEnd(page, engine);
      await page.keyboard.type("متن پیش از تصویر");
      await page.keyboard.press("Enter");
    });

    test("pasted image uploads with progress and inserts a mock:// image", async ({ page }) => {
      await configure(page, { latency: 600, progressSteps: 4, fail: false });
      await paste(page, { files: [IMAGE] });
      await expect.poll(async () => (await loggedEvents(page, "uploadStart")).length).toBe(1);
      const v = await expectValue(page, (x) => UPLOADED.test(x), "image markdown with mock:// URL");
      expect(v).toContain("متن پیش از تصویر");
      const progress = (await loggedEvents(page, "uploadProgress")) as Array<{ fraction: number }>;
      expect(progress.length).toBeGreaterThanOrEqual(2);
      const fractions = progress.map((p) => p.fraction);
      expect([...fractions].sort((a, b) => a - b)).toEqual(fractions);
      const end = (await loggedEvents(page, "uploadEnd")) as Array<{ ref?: { url: string }; error?: unknown }>;
      expect(end).toHaveLength(1);
      expect(end[0]!.error).toBeUndefined();
      expect(end[0]!.ref?.url).toMatch(/^mock:\/\/uploads\//);
      // No temporary placeholder text or blob URLs leak into the document.
      expect(v).not.toMatch(/blob:|uploading|placeholder/i);
    });

    test("forced failure removes the placeholder and reports an error", async ({ page }) => {
      await configure(page, { latency: 400, progressSteps: 4, fail: true });
      const before = await getValue(page);
      await dropFiles(page, engine === "wysiwyg" ? SEL.wysiwyg : SEL.source, [IMAGE]);
      await expect.poll(async () => (await loggedEvents(page, "uploadEnd")).length).toBe(1);
      const end = (await loggedEvents(page, "uploadEnd")) as Array<{ error?: unknown }>;
      expect(end[0]!.error).toBeDefined();
      await expect.poll(() => getValue(page)).toBe(before);
      expect(await getValue(page)).not.toContain("mock://");
    });

    test("files larger than maxSize are rejected before upload", async ({ page }) => {
      await configure(page, { maxSize: 10 });
      const before = await getValue(page);
      await dropFiles(page, engine === "wysiwyg" ? SEL.wysiwyg : SEL.source, [IMAGE]);
      // Negative assertion: let paste handling and a couple of frames run, then check the adapter was never called.
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));
      expect(await loggedEvents(page, "uploadStart")).toHaveLength(0);
      expect(await page.evaluate(() => window.__raasta.assets.uploads.length)).toBe(0);
      expect(await getValue(page)).toBe(before);
    });

    test("dropped image uploads too", async ({ page }) => {
      await configure(page, { latency: 200, progressSteps: 2, fail: false });
      await dropFiles(page, engine === "wysiwyg" ? SEL.wysiwyg : SEL.source, [IMAGE]);
      await expectValue(page, (x) => UPLOADED.test(x));
    });
  });
}

test("WYSIWYG displays uploaded images through resolvePreviewUrl", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
  await page.evaluate(() => window.__raasta.loadSource("![نمونه](mock://samples/sample-1.svg)\n"));
  const img = page.locator(`${SEL.wysiwyg} img:not(.ProseMirror-separator)`).first();
  await expect(img).toHaveAttribute("src", /^data:image\/svg\+xml/);
  // The stored URL is untouched.
  expect(await getValue(page)).toBe("![نمونه](mock://samples/sample-1.svg)\n");
});

test("image command opens the host picker and inserts the chosen asset", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
  await focusEnd(page, "wysiwyg");
  await page.evaluate(() => window.__raasta.editor.exec("image"));
  // The editor's image dialog offers "library" (AssetAdapter.openPicker); a host-less setup may open the picker directly.
  const library = page.locator('.rst-dialog[data-dialog="image"] [data-action="library"]');
  await expect(library.or(page.locator("[data-wb=picker]"))).toBeVisible();
  if (await library.isVisible()) await library.click();
  const picker = page.locator("[data-wb=picker]");
  await expect(picker).toBeVisible();
  await picker.locator('[data-wb-asset="mock://samples/sample-2.svg"]').click();
  await picker.locator("[data-wb=picker-ok]").click();
  // The editor dialog fills its form from the picked asset; confirm it.
  const insert = page.locator('.rst-dialog[data-dialog="image"] [data-action="insert"]');
  if (await insert.isVisible().catch(() => false)) {
    await expect(page.locator('.rst-dialog[data-dialog="image"] input[name="src"]')).toHaveValue("mock://samples/sample-2.svg");
    await insert.click();
  }
  await expectValue(page, (v) => v.includes("](mock://samples/sample-2.svg)"));
});

test("image dialog cancellation aborts a pending upload without inserting the result", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await configure(page, { latency: 6000 });
  await focusEnd(page, "wysiwyg");
  await page.evaluate(() => window.__raasta.editor.exec("image"));
  const dialog = page.locator('.rst-dialog[data-dialog="image"]');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png", buffer: Buffer.from(TINY_PNG, "base64"),
  });
  for (const action of ["insert", "upload", "library"]) {
    await expect(dialog.locator(`button[data-action="${action}"]`)).toBeDisabled();
  }
  await dialog.locator('[data-action="cancel"]').click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await loggedEvents(page, "uploadEnd")).length, { timeout: 2500 }).toBe(1);
  expect(await getValue(page)).toBe("");
  expect(await page.evaluate(() => window.__raasta.assets.uploads[0]?.url)).toBeUndefined();
});
