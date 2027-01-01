import { persian } from "../fixtures/persian";
import { fa } from "../src/i18n/fa";
import { expect, test } from "@playwright/test";

test("editor and reader share a text column", async ({ page }) => {
  await page.goto("/");
  await page.locator("aside input[type=file]").setInputFiles({
    name: "Morning pages.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("A little **writing** today."),
  });
  const title = page.getByLabel("Note title");
  await expect(title).toHaveValue("Morning pages");
  const left = (await title.boundingBox())!.x;
  for (const selector of [".rst-toolbar", ".ProseMirror p", ".lucide-folder"]) {
    const box = await page
      .locator("main " + selector)
      .first()
      .boundingBox();
    expect(Math.abs(box!.x - left)).toBeLessThan(3);
  }
  await page.getByRole("button", { name: "Reading view" }).click();
  const paragraph = page.locator("article p");
  await expect(paragraph).toContainText("writing");
  expect(Math.abs((await paragraph.boundingBox())!.x - left)).toBeLessThan(3);
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Morning pages" })).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
});

test("writing surface has no focus outline while keyboard controls retain one", async ({ page }) => {
  await page.goto("/");
  for (const [mode, selector] of [
    ["wysiwyg", ".ProseMirror"],
    ["source", ".cm-content"],
  ] as const) {
    await page.locator(`button[data-mode="${mode}"]`).click();
    const editor = page.locator(selector).first();
    await editor.focus();
    await page.keyboard.press("ArrowRight");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveCSS("outline-style", "none");
  }

  await page.getByRole("button", { name: "Toggle notes" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Reading view" })).toHaveCSS("outline-style", "solid");
});

test("Markdown typography survives the app stylesheet in editor and reader", async ({ page }) => {
  await page.goto("/");
  await page.locator("aside input[type=file]").setInputFiles({
    name: "Field notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Getting started\n\nA short paragraph.\n\n- First item\n- Second item"),
  });
  for (const selector of [".ProseMirror", "article"]) {
    const content = page.locator(selector).first();
    await expect(content.locator("h1")).toHaveText("Getting started");
    const metrics = await content.evaluate((el) => ({
      heading: parseFloat(getComputedStyle(el.querySelector("h1")!).fontSize),
      paragraph: parseFloat(getComputedStyle(el.querySelector("p")!).fontSize),
      marker: getComputedStyle(el.querySelector("ul")!).listStyleType,
      item: getComputedStyle(el.querySelector("li")!).display,
    }));
    expect(metrics.heading).toBeGreaterThan(metrics.paragraph);
    expect(metrics.marker).not.toBe("none");
    expect(metrics.item).toBe("list-item");
    if (selector === ".ProseMirror") await page.getByRole("button", { name: "Reading view" }).click();
  }
});

test("settings return keyboard focus and keep the Persian editor usable", async ({ page }) => {
  await page.goto("/");
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  await settings.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Language").click();
  await page.getByRole("option", { name: fa.language }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: fa.messages["Settings"], exact: true })).toBeFocused();
  await expect(page.locator(".rst-editor")).toHaveAttribute("dir", "rtl");
  const sidebar = await page.locator("aside").boundingBox();
  const main = await page.locator("main").boundingBox();
  expect(sidebar!.x).toBeGreaterThan(main!.x);
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.insertText(persian.title);
  await expect(page.locator(".ProseMirror").first()).toContainText(persian.title);
});

test("the drawer overlays the editor at the mobile breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 800 });
  await page.goto("/");
  const main = page.locator("main");
  await expect(main).toBeVisible();
  const before = await main.boundingBox();
  await page.getByRole("button", { name: "Toggle notes" }).click();
  await expect(page.locator("aside")).toHaveCSS("position", "fixed");
  expect(await main.boundingBox()).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(page.locator("aside")).toBeHidden();
});

test("reading view follows a link to a Markdown heading", async ({ page }) => {
  await page.goto("/");
  await page.locator("aside input[type=file]").setInputFiles({
    name: "Sections.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("[Jump](#last-section)\n\n" + "Paragraph\n\n".repeat(60) + "## Last section"),
  });
  await expect(page.getByLabel("Note title")).toHaveValue("Sections");
  await page.getByRole("button", { name: "Reading view" }).click();
  const heading = page.getByRole("heading", { name: "Last section" });
  await expect(heading).not.toBeInViewport();
  await page.getByRole("link", { name: "Jump" }).click();
  await expect(heading).toBeInViewport();
});
