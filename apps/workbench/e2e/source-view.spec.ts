import { expect, test, type Page } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench, setMode, surface } from "./utils";

const optionsButton = '.rst-toolbar [data-command="sourceOptions"]';
const optionsMenu = '.rst-menu[data-menu="source-options"]';
const doc = "First line\n" + "Long line of ordinary text. ".repeat(9) + "\nLast line";

async function expectView(page: Page, defaults: boolean) {
  const count = defaults ? 1 : 0;
  await expect(page.locator(".cm-lineNumbers")).toHaveCount(count);
  await expect(page.locator(".cm-activeLine")).toHaveCount(count);
  await expect(surface(page, "source")).toHaveCSS("white-space", defaults ? /break-spaces|pre-wrap/ : "pre");
  const line = page.locator(SEL.sourceLine).nth(1);
  if (defaults) await expect(line).not.toHaveCSS("font-family", /monospace/i);
  else await expect(line).toHaveCSS("font-family", /monospace/i);
  await expect
    .poll(() => line.evaluate((el) => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) * 2))
    .toBe(defaults);
}

for (const locale of ["en", "fa"] as const) {
  test("source view controls fit a narrow " + locale + " embed and persist through mode changes", async ({ page }) => {
    await openWorkbench(page, { mode: "source", locale, width: 340 });
    await loadText(page, doc);
    await focusEnd(page, "source");
    await expectView(page, true);
    for (const command of ["toggleLineNumbers", "toggleActiveLine", "toggleWordWrap", "toggleMonospace"]) {
      await page.locator(optionsButton).click();
      const menu = page.locator(optionsMenu);
      await expect(menu).toBeVisible();
      const box = (await menu.boundingBox())!;
      const frame = (await page.locator(SEL.root).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(frame.x);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
      const item = menu.locator('[data-command="' + command + '"]');
      await expect(item).toHaveAttribute("aria-pressed", String(command !== "toggleMonospace"));
      await item.click();
      await expect(surface(page, "source")).toBeFocused();
    }
    await expectView(page, false);
    await setMode(page, "wysiwyg");
    await expect(page.locator(optionsButton)).toBeHidden();
    await setMode(page, "split");
    await expect(page.locator(optionsButton)).toBeVisible();
    await expectView(page, false);
    expect(await getValue(page)).toBe(doc);
    expect(await page.evaluate(() => window.__raasta.editor.isDirty())).toBe(false);
  });
}

test("view flags apply on mount and update live without resetting selection or undo", async ({ page }) => {
  await openWorkbench(page, {
    mode: "source",
    width: 480,
    params: {
      "f.sourceLineNumbers": "0",
      "f.sourceActiveLine": "0",
      "f.sourceWordWrap": "0",
      "f.sourceMonospace": "1",
    },
  });
  await loadText(page, doc);
  await expectView(page, false);
  await focusEnd(page, "source");
  await page.keyboard.type("!");
  await page.evaluate(() =>
    window.__raasta.editor.updateOptions({
      features: { sourceLineNumbers: true, sourceActiveLine: true, sourceWordWrap: true, sourceMonospace: false },
    }),
  );
  await expectView(page, true);
  await expect(surface(page, "source")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => getValue(page)).toBe(doc);
});

test("the drawn source cursor follows the foreground when the theme changes", async ({ page }) => {
  await openWorkbench(page, { mode: "source", theme: "dark" });
  await loadText(page, "Cursor");
  await focusEnd(page, "source");
  const cursor = page.locator(".cm-cursor").first();
  const foreground = () => page.locator(".cm-editor").evaluate((el) => getComputedStyle(el).color);
  const dark = await foreground();
  await expect(cursor).toHaveCSS("border-left-color", dark);
  await page.evaluate(() => window.__raasta.editor.updateOptions({ theme: "light" }));
  await expect.poll(foreground).not.toBe(dark);
  await expect(cursor).toHaveCSS("border-left-color", await foreground());
});
