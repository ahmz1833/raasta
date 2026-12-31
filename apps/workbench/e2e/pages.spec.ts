import { expect, test } from "@playwright/test";

test.describe("<raasta-editor> web component", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/element.html");
    await expect(page.locator("body")).toHaveAttribute("data-wb-ready", /true|error/);
    expect(await page.locator("body").getAttribute("data-wb-ready"), await page.locator("[data-wb=submitted]").textContent() ?? "").toBe("true");
  });

  test("typing updates the form value and submit carries the MDX", async ({ page }) => {
    const el = page.locator("raasta-editor#wb-element");
    const surface = el.locator(".ProseMirror[contenteditable], .cm-content").first();
    await expect(surface).toBeVisible();
    await surface.click();
    await page.keyboard.type("سلام ");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("دنیا");
    await expect
      .poll(() => page.evaluate(() => new FormData(document.getElementById("wb-form") as HTMLFormElement).get("body")))
      .toMatch(/سلام \*\*دنیا\*\*/);
    await page.locator("[data-wb=submit]").click();
    const out = page.locator("[data-wb=submitted]");
    await expect(out).toHaveAttribute("data-submissions", "1");
    const submitted = JSON.parse((await out.textContent()) ?? "{}") as Record<string, string>;
    expect(submitted.title).toBe("یادداشت آزمایشی");
    expect(submitted.body?.trim()).toBe("سلام **دنیا**");
  });

  test("the element renders the editor root with the configured preset", async ({ page }) => {
    const root = page.locator("raasta-editor#wb-element .rst-editor");
    await expect(root).toBeVisible();
    await expect(root).toHaveAttribute("data-preset", "compact");
  });

  test("form reset clears the editor value", async ({ page }) => {
    const surface = page.locator("raasta-editor#wb-element").locator(".ProseMirror[contenteditable], .cm-content").first();
    await surface.click();
    await page.keyboard.type("موقت");
    await expect.poll(() => page.evaluate(() => new FormData(document.getElementById("wb-form") as HTMLFormElement).get("body"))).toContain("موقت");
    await page.locator("[data-wb=reset]").click();
    await expect.poll(() => page.evaluate(() => new FormData(document.getElementById("wb-form") as HTMLFormElement).get("body") ?? "")).not.toContain("موقت");
  });
});

test.describe("React page", () => {
  test("renders RaastaEditor with React component previews and a controlled value", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/react.html?mode=wysiwyg&fixture=jsx-components");
    const root = page.locator(".rst-editor");
    await expect(root).toBeVisible();
    await expect(page.locator('.rst-component[data-component="Alert"] [data-react="true"]').first()).toBeVisible();
    const surface = page.locator(".rst-wysiwyg .ProseMirror[contenteditable]");
    await surface.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" افزوده‌ری‌اکت");
    await expect(page.locator("[data-wb-output=react-value]")).toContainText("افزوده‌ری‌اکت");
    expect(errors).toEqual([]);
  });

  test("changing preset remounts cleanly", async ({ page }) => {
    await page.goto("/react.html?preset=cms&fixture=bidi-basics");
    await expect(page.locator(".rst-editor")).toHaveAttribute("data-preset", "cms");
    await page.locator("[data-wb-control=preset]").selectOption("obsidian");
    await expect(page.locator(".rst-editor")).toHaveAttribute("data-preset", "obsidian");
    await expect(page.locator(".rst-editor")).toHaveCount(1);
  });
});
