import { expect, test } from "@playwright/test";
import { SEL, openWorkbench, setMode } from "./utils";

for (const locale of ["en", "fa"] as const) {
  test(`toolbar keeps entire commands and accessible icon modes visible (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 1420, height: 800 });
    await openWorkbench(page, { mode: "wysiwyg", locale, theme: "dark", width: 1250 });
    const modes = page.locator(".rst-mode-switch button");
    await expect(modes).toHaveCount(3);
    for (const btn of await modes.all()) {
      await expect(btn).toHaveAccessibleName(/.+/);
      await expect(btn).toHaveText("");
      await expect(btn.locator("svg")).toBeVisible();
    }
    for (const mode of ["wysiwyg", "source", "split"] as const) {
      await setMode(page, mode);
      const active = page.locator(SEL.modeButton(mode));
      await expect(active).toHaveAttribute("aria-pressed", "true");
      const contrast = await active.evaluate((button) => {
        function luminance(color: string) {
          const [r, g, b] = color
            .match(/\d+/g)!
            .slice(0, 3)
            .map((v) => {
              const c = Number(v) / 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        }
        const bg = luminance(getComputedStyle(button).backgroundColor);
        const fg = luminance(getComputedStyle(button).color);
        const track = luminance(getComputedStyle(button.parentElement!).backgroundColor);
        return [fg, track].map((v) => (Math.max(bg, v) + 0.05) / (Math.min(bg, v) + 0.05));
      });
      expect(Math.min(...contrast)).toBeGreaterThan(3);
      const clipped = await page.evaluate(async () => {
        const failures = [];
        for (const width of [
          1250, 1066, 1030, 1000, 976, 948, 937, 905, 887, 834, 748, 640, 480, 478, 320, 260, 1200,
        ]) {
          window.__raasta.setWidth(width);
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          const rail = document.querySelector(".rst-toolbar-items")!;
          const bounds = rail.getBoundingClientRect();
          for (const item of rail.children) {
            const rect = item.getBoundingClientRect();
            if (!rect.width || getComputedStyle(item).visibility === "hidden") continue;
            if (rect.left < bounds.left - 0.1 || rect.right > bounds.right + 0.1)
              failures.push([width, item.getAttribute("data-command")]);
          }
          const toolbar = document.querySelector(".rst-toolbar")!;
          if (toolbar.scrollWidth > toolbar.clientWidth + 1) failures.push([width, "toolbar"]);
          if (toolbar.querySelectorAll("button[tabindex='0']:not(:disabled)").length !== 1)
            failures.push([width, "keyboard"]);
        }
        return failures;
      });
      expect(clipped).toEqual([]);
    }
  });
}

test("overflow returns keyboard focus to a visible command when resizing", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", width: 1200 });
  const resize = (width: number) => page.evaluate((w) => window.__raasta.setWidth(w), width);
  const more = page.locator(SEL.toolbarMore);
  await page.locator('.rst-toolbar-items [data-command="toggleDir"]').focus();
  await resize(650);
  await expect(more).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const menu = page.locator(SEL.overflowMenu);
  await expect(menu).toBeVisible();
  const count = await menu.locator("[data-command]").count();
  await resize(300);
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  expect(await menu.locator("[data-command]").count()).toBeGreaterThan(count);
  await resize(1200);
  await expect(menu).toBeHidden();
  await expect(more).toBeHidden();
  await expect(page.locator(".rst-toolbar-items button:focus")).toBeVisible();
});
