import { expect, test } from "@playwright/test";

function attachErrorCollectors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

test.describe("Raasta public site", () => {
  test("loads in English by default, toggles to Persian RTL, and hero editor is interactive", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("#hero-title")).toContainText("Every direction");

    // Hero editor mounts and accepts typing
    const heroHost = page.locator("#hero-editor");
    await expect(heroHost).toHaveAttribute("data-state", "ready");
    const editable = heroHost.locator('.ProseMirror, [contenteditable="true"]').first();
    await expect(editable).toBeVisible();
    await editable.locator("h1").first().click();
    await page.keyboard.type(" سلام");
    await expect(editable).toContainText("سلام");

    // Toggle language to Persian
    await page.locator('[data-action="lang"]').first().click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#hero-title")).toContainText("هر جهتی");

    // Toggle back to English
    await page.locator('[data-action="lang"]').first().click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    expect(errors).toEqual([]);
  });

  test("Persian bug lab, BiDi X-ray, presets, and install tabs work cleanly", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto("/");

    // Scroll to Persian section & switch tabs
    await page.locator("#persian").scrollIntoViewIfNeeded();
    await expect(page.locator("#bug-editor")).toHaveAttribute("data-state", "ready");
    await page.locator("#bug-tab-zwnj").click();
    await expect(page.locator("#bug-title")).toContainText("Half-space");

    // BiDi X-ray toggles order
    await page.locator('#xray-order [data-order="memory"]').click();
    await expect(page.locator("#xray-raasta .bx-stage")).toHaveAttribute("data-order", "memory");
    await page.locator('#xray-order [data-order="screen"]').click();
    await expect(page.locator("#xray-raasta .bx-stage")).toHaveAttribute("data-order", "screen");

    // Presets gallery renders 5 cards & switches
    await page.locator("#presets").scrollIntoViewIfNeeded();
    await expect(page.locator(".preset-card")).toHaveCount(5);
    await expect(page.locator("#preset-editor")).toHaveAttribute("data-state", "ready");
    await page.locator('.preset-card[data-preset="typora"]').click();
    await expect(page.locator('.preset-card[data-preset="typora"]')).toHaveAttribute("aria-checked", "true");

    // Install tabs switch
    await page.locator("#install").scrollIntoViewIfNeeded();
    await page.locator("#snip-react").click();
    await expect(page.locator("#code-file")).toHaveText("ArticleEditor.tsx");
    await expect(page.locator("#code-body")).toContainText("RaastaEditor");

    expect(errors).toEqual([]);
  });

  test("Lab loads, mounts editor, switches to a fixture, and updates preview/output", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto("/lab/");

    const editorHost = page.locator("#lab-editor");
    await expect(editorHost).toHaveAttribute("data-state", "ready");
    await expect(page.locator("#lab-preview .rst-content")).toBeVisible();

    // Load a real fixture from fixtures/
    await page.locator("#lab-sample").selectOption("bidi-basics");
    await expect(page.locator("#lab-preview .rst-content")).not.toBeEmpty();

    // Open output pane and check synced source
    await page.locator("#toggle-output").click();
    await expect(page.locator("#pane-output")).toBeVisible();
    await expect(page.locator("#lab-output-code")).not.toBeEmpty();

    // Open settings drawer
    await page.locator("#lab-settings-btn").click();
    await expect(page.locator("#lab-drawer")).toHaveAttribute("data-open", "true");
    await page.locator("#lab-drawer-close").click();

    expect(errors).toEqual([]);
  });

  test("zero horizontal scroll at 360px on home and lab in EN and FA", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 360, height: 800 });

    for (const path of ["/", "/?lang=fa", "/lab/", "/lab/?lang=fa"]) {
      await page.goto(path);
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth, `Horizontal overflow on ${path}`).toBeLessThanOrEqual(overflow.clientWidth);
    }

    expect(errors).toEqual([]);
  });
});
