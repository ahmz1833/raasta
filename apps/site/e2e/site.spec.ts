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
    await expect(page.locator('a[href="docs/fa/guide/install"]')).toHaveCount(1);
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
    await page.locator("#bug-tab-caret").click();
    await expect(page.locator("#bug-title")).toContainText("next letter");
    await expect(page.locator("#bug-editor")).toContainText("React");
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
    await expect(page.locator("#npm-cmd")).toHaveText("npm install @raasta/editor");
    await expect(page.locator("#code-body")).toContainText("npm install @raasta/editor");
    await expect(page.locator("#code-body")).toContainText("npm install @raasta/react");
    await expect(page.locator("#code-body")).toContainText("npm install @raasta/renderer");
    await page.locator("#snip-renderer").click();
    await expect(page.locator("#code-body")).toContainText('import { renderToHtml } from "@raasta/renderer"');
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

  for (const locale of ["en", "fa"]) {
    test(`Lab keeps native list markers in the editor and preview (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/lab/?lang=${locale}`);
      await expect(page.locator("#lab-editor")).toHaveAttribute("data-state", "ready");
      await page.locator("#lab-sample").selectOption("lists-tasks");
      for (const selector of ["#lab-editor .ProseMirror", "#lab-preview .rst-content"]) {
        const root = page.locator(selector);
        const numbers = locale === "fa" ? "persian" : "decimal";
        await expect(root.locator('ol[start="3"] > li')).toHaveCount(3);
        for (const [item, marker] of [
          ["ul > li", "disc"],
          ["ul ul > li", "circle"],
          ["ul ul ul > li", "square"],
          ["ol > li", numbers],
          ["ol ol > li", numbers],
          ['ol[start="10"] > li', numbers],
        ] as const) {
          const li = root.locator(item).first();
          await expect(li).toHaveCSS("display", "list-item");
          await expect(li).toHaveCSS("list-style-type", marker);
          await expect(li).toHaveCSS("list-style-position", "outside");
          await expect(li).toHaveCSS("direction", "rtl");
        }
        for (const list of ["ul", "ol"]) {
          const task = root.locator(`${list} > li`).filter({ has: page.getByRole("checkbox") }).first();
          await expect(task).toHaveCSS("list-style-type", "none");
        }
      }
    });
  }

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

test("the Lab settings panel slides on screen in Persian", async ({ page }) => {
  await page.goto("/lab/?lang=fa");
  await expect(page.locator("#lab-editor")).toHaveAttribute("data-state", "ready");
  await page.locator("#lab-settings-btn").click();
  await expect(page.locator("#lab-drawer")).toBeInViewport({ ratio: 1 });
  await page.locator("#lab-drawer-close").click();
  await expect(page.locator("#lab-drawer")).not.toBeInViewport();
});

test("long inline code stays inside the Lab editor and preview", async ({ page }) => {
  await page.setViewportSize({ width: 1250, height: 900 });
  const token = "unbroken_identifier".repeat(24);
  const value = [
    "Example `" + token + "` with a suffix",
    "آزمایش `" + "npm install package ".repeat(22) + "\n@raasta/core` برای نمایش",
    "- `" + token + "`",
    "```js\n" + token + "\n```",
  ].join("\n\n");
  const state = Buffer.from(JSON.stringify({ value })).toString("base64url");
  await page.goto("/lab/?lang=fa#s=u." + state);
  for (const selector of ["#lab-editor .ProseMirror", "#lab-preview .rst-content"]) {
    const root = page.locator(selector);
    const spans = root.locator("code:not(pre code)");
    await expect(spans).toHaveCount(3);
    for (const code of await spans.all()) {
      await expect(code).toHaveCSS("direction", "ltr");
      expect(await code.evaluate((el) => el.getClientRects().length)).toBeGreaterThan(1);
    }
    expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  const fence = page.locator("#lab-preview .rst-content pre");
  await expect(fence.locator("code")).toHaveCSS("white-space", "pre");
  expect(await fence.evaluate((el) => el.scrollWidth)).toBeGreaterThan(await fence.evaluate((el) => el.clientWidth));
});

test("Lab code fences inside RTL lists keep a single aligned frame", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto("/lab/?lang=fa");
  await expect(page.locator("#lab-editor")).toHaveAttribute("data-state", "ready");
  await page.locator("#lab-sample").selectOption("lists-tasks");
  const block = page.locator("#lab-preview li[dir=rtl] .rst-code-block").first();
  await expect(block.locator(".rst-code-language")).toHaveText("bash");
  await expect(block.locator(".rst-code-copy svg")).toBeVisible();
  await expect(block.locator("pre code")).toHaveCSS("border-width", "0px");
  await expect(block.locator("pre code")).toHaveCSS("direction", "ltr");
  const height = await block
    .locator("pre code")
    .evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
  expect(height).toBeCloseTo(1, 1);
  await expect(page.locator("#lab-editor .rst-island-copy svg").first()).toBeVisible();
});

test("RTL heading hashes stay separate when a single hash is selected in the Lab", async ({ page }) => {
  const value = ["## ۱. مقدمه", "", "### چه مواردی خارج هستند؟", "", "## ۲. بخش دوم", "", "### **عنوان**"].join("\n");
  const state = Buffer.from(JSON.stringify({ value, mode: "source" })).toString("base64url");
  await page.goto("/lab/#s=u." + state);
  const editor = page.locator("#lab-editor .rst-editor");
  const preview = page.locator("#lab-preview .rst-content");
  await expect(editor).toHaveAttribute("dir", "ltr");
  await expect(editor).toHaveAttribute("data-dir", "ltr");
  await expect(preview).toHaveAttribute("dir", "ltr");
  const headings = editor.locator(".cm-line.rst-line-heading");
  await expect(headings).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  await headings.first().click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("Shift+ArrowLeft");
  const matches = headings.nth(1).locator(".cm-selectionMatch");
  await expect(matches).toHaveCount(3);
  for (const match of await matches.all()) {
    await expect(match).toHaveText("#");
    await expect(match.locator("span")).toHaveCSS("font-variant-ligatures", "none");
  }
  await expect(headings.nth(1)).toHaveCSS("direction", "rtl");
  await expect(headings.nth(1)).toHaveText("### چه مواردی خارج هستند؟");
  await expect(preview.locator("h3").first()).toHaveCSS("direction", "rtl");
  await page.locator('[data-action="lang"]').first().click();
  await expect(editor).toHaveAttribute("dir", "rtl");
  await expect(editor).toHaveAttribute("data-dir", "rtl");
  await expect(preview).toHaveAttribute("dir", "rtl");
});

test("Lab only renders visible views and resizes a long split document once on release", async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 940 });
  const errors = attachErrorCollectors(page);
  await page.goto("/lab/");
  await expect(page.locator("#lab-editor")).toHaveAttribute("data-state", "ready");
  await page.click("#toggle-preview");
  await page.click("#lab-mode [data-mode=split]");
  await page.selectOption("#lab-sample", "long-article");
  const preview = page.locator(".rst-split-preview .rst-content");
  await expect.poll(() => preview.evaluate(el => el.textContent?.length)).toBeGreaterThan(50000);
  await expect(page.locator("#lab-preview .rst-content")).toHaveCount(0);
  await expect(page.locator("#lab-output-code")).toBeEmpty();
  const divider = page.locator(".rst-split-divider");
  const box = (await divider.boundingBox())!;
  const width = () => preview.evaluate(el => el.parentElement!.clientWidth);
  const before = await width();
  await page.mouse.move(box.x + 3, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 153, box.y + 20, { steps: 6 });
  expect((await divider.boundingBox())!.x - box.x).toBeCloseTo(150, 0);
  expect(await width()).toBe(before);
  await page.mouse.up();
  await expect.poll(width).toBeLessThan(before - 140);
  await page.selectOption("#lab-sample", "bidi-basics");
  await expect.poll(() => preview.evaluate(el => el.textContent?.length)).toBeLessThan(50000);
  await page.locator(".cm-line").nth(2).click();
  await page.keyboard.type("quickedit");
  await page.click("#toggle-preview");
  await expect(page.locator("#lab-preview .rst-content")).toContainText("quickedit");
  await page.click("#toggle-output");
  await expect(page.locator("#lab-output-code")).toContainText("quickedit");
  expect(errors).toEqual([]);
});

test("choosing a demo keeps the whole widget in view below the header", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  for (const [tabs, widget, editor] of [
    ["#bug-tabs [role=tab]", ".bug-lab", "#bug-editor"],
    ["#tour-steps [role=tab]", ".tour-grid", "#tour-editor"],
  ] as const) {
    await page.goto("/?lang=fa");
    await page.locator(tabs).first().scrollIntoViewIfNeeded();
    await expect(page.locator(editor)).toHaveAttribute("data-state", "ready");
    for (const tab of await page.locator(tabs).all()) {
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect
        .poll(() =>
          page.evaluate((selector) => {
            const header = document.querySelector(".site-header")!.getBoundingClientRect().bottom;
            const { top, bottom, height } = document.querySelector(selector)!.getBoundingClientRect();
            return top >= header && (bottom <= innerHeight || height > innerHeight - header);
          }, widget),
        )
        .toBe(true);
    }
  }
});
