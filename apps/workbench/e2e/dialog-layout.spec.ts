import { expect, test, type Locator } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench } from "./utils";

async function checkPanel(panel: Locator) {
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAccessibleName(/.+/);
  await expect(panel).toHaveCSS("animation-name", "none");
  const dimensions = await panel.evaluate((node) => {
    const root = node.closest(".rst-editor")!.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return {
      inside: box.left >= root.left && box.right <= root.right && box.top >= root.top && box.bottom <= root.bottom,
      overflow: node.scrollWidth - node.clientWidth,
    };
  });
  expect(dimensions).toEqual({ inside: true, overflow: 0 });
}

for (const locale of ["en", "fa"] as const) {
  test(`insertion controls fit the editor, respect reduced motion and preserve selection (${locale})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWorkbench(page, {
      mode: "wysiwyg",
      params: { height: locale === "fa" ? "auto" : "fill" },
      width: locale === "fa" ? 285 : 820,
      locale,
      theme: locale === "fa" ? "dark" : "light",
    });
    const original = "A test paragraph";
    await loadText(page, original);
    await focusEnd(page, "wysiwyg");
    await page.keyboard.press("Shift+Home");
    await page.keyboard.press("ControlOrMeta+k");
    const link = page.locator(".rst-link-popover");
    await checkPanel(link);
    await expect(link.locator("input").first()).toBeFocused();
    await link.locator("input").first().fill("javascript:bad");
    await link.locator('[data-action="apply"]').click();
    await expect(link.getByRole("alert")).toBeVisible();
    await checkPanel(link);
    await link.locator('[data-action="cancel"]').click();
    await expect(link).toBeHidden();
    await expect(page.locator(SEL.wysiwyg)).toBeFocused();
    await page.evaluate(() => window.__raasta.editor.exec("image"));
    const image = page.locator('.rst-dialog[data-dialog="image"]');
    await checkPanel(image);
    await expect(image.locator('input[name="src"]')).toBeFocused();
    await image.locator('[data-action="cancel"]').click();
    await expect(image).toBeHidden();
    await page.evaluate(() => window.__raasta.editor.exec("component"));
    const component = page.locator('.rst-dialog[data-dialog="component"]');
    await checkPanel(component);
    const options = component.locator(".rst-component-option");
    await expect(options.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(options.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(component).toBeHidden();
    expect(await getValue(page)).toBe(original);
  });
}

test("image and component editors stay inside a short, narrow pane", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWorkbench(page, { mode: "wysiwyg", width: 308, locale: "fa", params: { height: "400px" } });
  const prefix = "A line of text.\n\n".repeat(12);
  await loadText(page, prefix + '![Sample](mock://samples/sample-1.svg)\n\n<Alert type="info">\n\nSample\n\n</Alert>');
  const image = page.locator(".rst-image img").first();
  await image.click();
  await checkPanel(page.locator(".rst-image .rst-popover"));
  await page.keyboard.press("Escape");
  await page.locator(".rst-component-children p").first().click();
  await page.locator(".rst-component-props-button").first().click();
  const props = page.locator(".rst-props-popover");
  await checkPanel(props);
  await expect(props.locator("button[type=submit]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(props).toBeHidden();
});
