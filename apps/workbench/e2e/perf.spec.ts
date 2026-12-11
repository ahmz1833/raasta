import { expect, test } from "@playwright/test";
import { SEL, getValue, openWorkbench } from "./utils";

test.describe("performance budgets @slow @perf", () => {
  test.slow();

  for (const mode of ["wysiwyg", "source", "split"] as const) {
    test(`long-article loads and stays responsive in ${mode}`, async ({ page }) => {
      await openWorkbench(page, { mode, preset: "cms", width: 1200 });
      const loadMs = await page.evaluate(async () => {
        const t0 = performance.now();
        window.__raasta.setFixture("long-article");
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        return performance.now() - t0;
      });
      expect(loadMs, `load took ${Math.round(loadMs)}ms`).toBeLessThan(4000);
      const original = await page.evaluate(() => window.__raasta.fixtures["long-article"]!);
      expect(await getValue(page)).toBe(original);

      const target = mode === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine;
      await page.locator(target).nth(3).click();
      const typed = "ویرایش سریع";
      const t0 = Date.now();
      await page.keyboard.type(typed);
      await expect.poll(() => getValue(page).then((v) => v.includes(typed))).toBe(true);
      const perKey = (Date.now() - t0) / typed.length;
      expect(perKey, `${Math.round(perKey)}ms per key`).toBeLessThan(150);

      const getValueMs = await page.evaluate(() => {
        const t = performance.now();
        for (let i = 0; i < 5; i++) window.__raasta.editor.getValue();
        return (performance.now() - t) / 5;
      });
      expect(getValueMs, `getValue ${Math.round(getValueMs)}ms`).toBeLessThan(250);
    });
  }
});
