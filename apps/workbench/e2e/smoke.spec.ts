import { expect, test } from "@playwright/test";
import { fixtures } from "../../../fixtures/index";
import { SEL, getMode, getValue, openWorkbench, setFixture, trackErrors } from "./utils";

test.describe("workbench harness", () => {
  test("boots with the locked window.__raasta contract", async ({ page }) => {
    const errors = trackErrors(page);
    await openWorkbench(page, { minimal: false, fixture: "bidi-basics" });
    const shape = await page.evaluate(() => {
      const r = window.__raasta;
      return {
        editor: typeof r.editor.getValue,
        ready: r.ready instanceof Promise,
        setFixture: typeof r.setFixture,
        setOptions: typeof r.setOptions,
        setWidth: typeof r.setWidth,
        fixtures: Object.keys(r.fixtures).length,
      };
    });
    expect(shape).toEqual({ editor: "function", ready: true, setFixture: "function", setOptions: "function", setWidth: "function", fixtures: expect.any(Number) });
    expect(shape.fixtures).toBeGreaterThanOrEqual(fixtures.length);
    await expect(page.locator(".wb-sidebar")).toBeVisible();
    await expect(page.locator("[data-wb=inspector]")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("fixture index matches the .mdx files on disk", async ({ page }) => {
    await openWorkbench(page);
    const onDisk = await page.evaluate(() => Object.keys(window.__raasta.fixtures).sort());
    expect(fixtures.map((f) => f.id).sort()).toEqual(onDisk);
  });

  test("URL params configure the initial editor", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", mode: "source", fixture: "bidi-basics", width: 540, locale: "en", theme: "dark" });
    const root = page.locator(SEL.root);
    await expect(root).toHaveAttribute("data-preset", "cms");
    await expect(root).toHaveAttribute("data-mode", "source");
    expect(await getMode(page)).toBe("source");
    const opts = await page.evaluate(() => {
      const o = window.__raasta.editor.getOptions();
      return { locale: o.locale, theme: o.theme };
    });
    expect(opts).toEqual({ locale: "en", theme: "dark" });
    const width = await root.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(width).toBeLessThanOrEqual(540);
    expect(width).toBeGreaterThan(500);
    expect(await getValue(page)).toBe(await page.evaluate(() => window.__raasta.fixtures["bidi-basics"]));
  });

  test("URL params reach the layout options", async ({ page }) => {
    const layout = { splitCollapseWidthPx: 600, splitRatio: 0.4, zoom: 1.2, lineSpacing: 0.9 };
    await openWorkbench(page, {
      params: Object.fromEntries(Object.entries(layout).map(([k, v]) => [`l.${k}`, String(v)])),
    });
    expect(await page.evaluate(() => window.__raasta.editor.getOptions().layout)).toMatchObject(layout);
  });

  test("chrome=minimal hides all workbench chrome", async ({ page }) => {
    await openWorkbench(page, { fixture: "bidi-basics" });
    await expect(page.locator(".wb-sidebar")).toBeHidden();
    await expect(page.locator("[data-wb=inspector]")).toBeHidden();
    await expect(page.locator(".wb-header")).toBeHidden();
  });

  test("every fixture loads in the default preset without page errors @slow", async ({ page }) => {
    test.slow();
    const errors = trackErrors(page);
    await openWorkbench(page);
    for (const f of fixtures) {
      const text = await setFixture(page, f.id);
      if (!f.expectsErrors) expect(await getValue(page), `${f.id} value after load`).toBe(text);
      await expect(page.locator(SEL.root)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("setOptions recreates the editor with merged options", async ({ page }) => {
    await openWorkbench(page, { preset: "typora", fixture: "bidi-basics" });
    const before = await page.evaluate(() => window.__raasta.editor);
    expect(before).toBeTruthy();
    await page.evaluate(() => window.__raasta.setOptions({ preset: "obsidian" }));
    await expect(page.locator(SEL.root)).toHaveAttribute("data-preset", "obsidian");
    const same = await page.evaluate(() => {
      const v = window.__raasta.editor.getValue();
      return v === window.__raasta.fixtures["bidi-basics"];
    });
    expect(same).toBe(true);
    await expect(page.locator(SEL.root)).toHaveCount(1);
  });

  test("setWidth resizes the device frame", async ({ page }) => {
    await openWorkbench(page);
    for (const w of [360, 768] as const) {
      await page.evaluate((px) => window.__raasta.setWidth(px), w);
      await expect.poll(() => page.locator(SEL.root).evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBeLessThanOrEqual(w);
    }
  });
});
