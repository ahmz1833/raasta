import { expect, test } from "@playwright/test";
import { SEL, expectValue, focusEnd, getValue, openWorkbench } from "./utils";

const W = SEL.wysiwyg;

test.describe("slash menu", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
    await focusEnd(page, "wysiwyg");
  });

  test("/ opens a listbox with options and a selected item", async ({ page }) => {
    await page.keyboard.type("/");
    const menu = page.locator(SEL.slashMenu);
    await expect(menu).toBeVisible();
    expect(await menu.locator("[role=option][data-slash-id]").count()).toBeGreaterThan(3);
    await expect(menu.locator('[role=option][aria-selected="true"]')).toHaveCount(1);
    const first = await menu.locator('[role=option][aria-selected="true"]').getAttribute("data-slash-id");
    await page.keyboard.press("ArrowDown");
    await expect(menu.locator('[role=option][aria-selected="true"]')).not.toHaveAttribute("data-slash-id", first!);
  });

  for (const query of ["جدول", "table"]) {
    test(`filtering with "${query}" and Enter inserts a table`, async ({ page }) => {
      await page.keyboard.type(`/${query}`);
      const menu = page.locator(SEL.slashMenu);
      await expect(menu).toBeVisible();
      await expect(menu.locator('[role=option][aria-selected="true"]')).toHaveAttribute("data-slash-id", /table/i);
      await page.keyboard.press("Enter");
      await expect(menu).toBeHidden();
      await expect(page.locator(`${W} table`)).toHaveCount(1);
      const v = await expectValue(page, (x) => x.includes("|"));
      expect(v).not.toContain(`/${query}`);
    });
  }

  test("filtering with a Persian heading keyword", async ({ page }) => {
    await page.keyboard.type("/تیتر");
    await expect(page.locator(SEL.slashMenu)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator(`${W} h1, ${W} h2, ${W} h3`)).toHaveCount(1);
  });

  test("Escape closes the menu and keeps the typed text", async ({ page }) => {
    await page.keyboard.type("/جد");
    await expect(page.locator(SEL.slashMenu)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(SEL.slashMenu)).toBeHidden();
    expect((await getValue(page)).trim()).toBe("/جد");
  });

  test("a slash inside a word or URL does not open the menu", async ({ page }) => {
    await page.keyboard.type("و/یا https://example.com/path");
    await expect(page.locator(SEL.slashMenu)).toBeHidden();
  });

  test("menu stays inside the editor at a narrow width", async ({ page }) => {
    await page.evaluate(() => window.__raasta.setWidth(360));
    await page.keyboard.type("/");
    const menu = page.locator(SEL.slashMenu);
    await expect(menu).toBeVisible();
    const [m, r] = await Promise.all([menu.boundingBox(), page.locator(SEL.root).boundingBox()]);
    expect(m!.x).toBeGreaterThanOrEqual(r!.x - 1);
    expect(m!.x + m!.width).toBeLessThanOrEqual(r!.x + r!.width + 1);
  });
});

test("slash menu can be disabled through chrome options", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", params: { "c.slashMenu": "0" } });
  await focusEnd(page, "wysiwyg");
  await page.keyboard.type("/");
  await expect(page.locator(SEL.slashMenu)).toHaveCount(0);
});

test.describe("bubble menu", () => {
  test("appears on selection and toggles bold", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "obsidian", params: { "c.bubbleMenu": "1" } });
    await focusEnd(page, "wysiwyg");
    await page.keyboard.type("سلام دنیا");
    const bubble = page.locator(SEL.bubbleMenu);
    await expect(bubble).toBeHidden();
    await page.keyboard.press("Shift+Home");
    await expect(bubble).toBeVisible();
    const bold = bubble.locator('button[data-command="bold"]');
    await expect(bold).toHaveAttribute("aria-pressed", "false");
    await bold.click();
    await expectValue(page, (v) => v.trim() === "**سلام دنیا**");
    await expect(bold).toHaveAttribute("aria-pressed", "true");
    await bold.click();
    await expectValue(page, (v) => v.trim() === "سلام دنیا");
    // Collapsing the selection hides the menu.
    await page.keyboard.press("End");
    await expect(bubble).toBeHidden();
  });

  test("italic and code from the bubble menu", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "obsidian", params: { "c.bubbleMenu": "1" } });
    await focusEnd(page, "wysiwyg");
    await page.keyboard.type("کلمه");
    await page.keyboard.press("Shift+Home");
    await page.locator(`${SEL.bubbleMenu} button[data-command="italic"]`).click();
    await expectValue(page, (v) => v.trim() === "*کلمه*");
    await page.keyboard.press("Shift+Home");
    await page.locator(`${SEL.bubbleMenu} button[data-command="italic"]`).click();
    await page.keyboard.press("Shift+Home");
    await page.locator(`${SEL.bubbleMenu} button[data-command="code"]`).click();
    await expectValue(page, (v) => v.trim() === "`کلمه`");
  });
});

test("toolbar bold button reflects active state", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
  await focusEnd(page, "wysiwyg");
  const bold = page.locator(`${SEL.toolbar} button[data-command="bold"]`);
  await bold.click();
  await page.keyboard.type("پررنگ");
  await expectValue(page, (v) => v.trim() === "**پررنگ**");
  await expect(bold).toHaveAttribute("aria-pressed", "true");
});
