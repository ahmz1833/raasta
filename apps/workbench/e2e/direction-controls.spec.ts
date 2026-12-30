import { expect, test } from "@playwright/test";
import { SEL, focusEnd, getMode, getValue, loadText, openWorkbench, paste, setMode } from "./utils";

const RLM = "\u200f";
const LRM = "\u200e";
const ALM = "\u061c";
const paragraph = "a متن فارسی";
const heading = "عنوان فارسی";
const item = "مورد فارسی";
const href = "https://example.com/كي";
const mixed = [
  "Docs متن فارسی",
  "a `longEnglishIdentifier` متن فارسی",
  "a $abcdefghijklmnopqrstuvwxyz$ متن فارسی",
  "a [متن فارسی](https://example.com/long-english-destination)",
];

for (const mode of ["source", "wysiwyg"] as const) {
  const other = mode === "source" ? "wysiwyg" : "source";

  test(`${mode} cycles automatic and forced direction with the keyboard and toolbar`, async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 900 });
    await openWorkbench(page, { mode, width: "100%", preset: "cms" });
    await loadText(page, paragraph);
    await focusEnd(page, mode);
    const button = page.locator(`${SEL.toolbar} button[data-command="toggleDir"]`);
    const block = page.locator(mode === "source" ? SEL.sourceLine : `${SEL.wysiwyg} p`);
    const path = button.locator("svg path");
    const auto = await path.getAttribute("d");
    const icons = new Set<string | null>();
    for (const control of ["keyboard", "toolbar"]) {
      for (const [mark, override, dir] of [
        [LRM, "ltr", "ltr"],
        [RLM, "rtl", "rtl"],
        ["", "auto", "rtl"],
      ] as const) {
        if (control === "keyboard") await page.keyboard.press("Control+Shift+KeyD");
        else await button.click();
        await expect.poll(async () => (await getValue(page)).trimEnd()).toBe(mark + paragraph);
        await expect(block).toHaveCSS("direction", dir);
        await expect(button).toHaveAttribute("data-dir-override", override);
        await expect(button).toHaveAttribute("aria-pressed", String(override !== "auto"));
        const current = await path.getAttribute("d");
        icons.add(current);
        if (override === "auto") expect(current).toBe(auto);
      }
      expect(icons.size).toBe(3);
    }
    await loadText(page, "English text");
    await expect(button).toHaveAttribute("data-dir", "ltr");
    await expect(path).not.toHaveAttribute("d", auto!);
  });

  test(`${mode} replaces conflicting marks inside Markdown structures across mode changes`, async ({ page }) => {
    await openWorkbench(page, { mode });
    await loadText(page, `## ${LRM}${heading}\n\n> - ${LRM}${RLM}${ALM}${item}`);
    await focusEnd(page, mode);
    await page.keyboard.press("Control+Shift+KeyD");
    const expected = `## ${LRM}${heading}\n\n> - ${RLM}${item}`;
    await expect.poll(async () => (await getValue(page)).trimEnd()).toBe(expected);
    await setMode(page, other);
    await expect.poll(() => getMode(page)).toBe(other);
    const line = page.locator(other === "source" ? SEL.sourceLine : `${SEL.wysiwyg} blockquote li p`).last();
    await expect(line).toContainText(item);
    await expect(line).toHaveCSS("direction", "rtl");
    await setMode(page, mode);
    await expect.poll(() => getMode(page)).toBe(mode);
    await expect.poll(async () => (await getValue(page)).trimEnd()).toBe(expected);
  });

  test(`${mode} normalizes pasted link labels and preserves their destination across modes`, async ({ page }) => {
    await openWorkbench(page, { mode, preset: "cms", locale: "fa" });
    await focusEnd(page, mode);
    const markdown = `كي [كي](${href})`;
    await paste(
      page,
      mode === "source" ? { text: markdown } : { text: markdown, html: `<p>كي <a href="${href}">كي</a></p>` },
    );
    const expected = `کی [کی](${href})`;
    await expect.poll(async () => (await getValue(page)).trimEnd()).toBe(expected);
    await setMode(page, other);
    await expect.poll(() => getMode(page)).toBe(other);
    await expect.poll(async () => (await getValue(page)).trimEnd()).toBe(expected);
  });
}

test("source, preview and rich text detect the same direction for mixed text", async ({ page }) => {
  await openWorkbench(page, { mode: "split" });
  const english = "Plain English text with one متن؟؟؟";
  await loadText(page, [...mixed, english].join("\n\n"));
  for (const selector of [SEL.sourceLine, `${SEL.preview} p`]) {
    await expect(page.locator(selector).filter({ hasText: english })).toHaveCSS("direction", "ltr");
    const blocks = page.locator(selector).filter({ hasText: "متن فارسی" });
    await expect(blocks).toHaveCount(mixed.length);
    for (const block of await blocks.all()) await expect(block).toHaveCSS("direction", "rtl");
  }
  await setMode(page, "wysiwyg");
  await expect(page.locator(`${SEL.wysiwyg} p`).filter({ hasText: english })).toHaveCSS("direction", "ltr");
  const paragraphs = page.locator(`${SEL.wysiwyg} p`).filter({ hasText: "متن فارسی" });
  await expect(paragraphs).toHaveCount(mixed.length);
  for (const block of await paragraphs.all()) await expect(block).toHaveCSS("direction", "rtl");
});

test("floating and overflow menus use the same direction icon as the toolbar", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", locale: "en", width: 380 });
  await loadText(page, "English");
  await focusEnd(page, "wysiwyg");
  await page.keyboard.press("Shift+Home");
  const button = 'button[data-command="toggleDir"]';
  const toolbar = page.locator(SEL.toolbar).locator(button);
  const bubble = page.locator(SEL.bubbleMenu).locator(button);
  await expect(bubble).toBeVisible();
  const auto = (await toolbar.locator("path").getAttribute("d"))!;
  await expect(bubble.locator("path")).toHaveAttribute("d", auto);
  await bubble.click();
  await expect(toolbar).toHaveAttribute("data-dir-override", "rtl");
  await expect(toolbar.locator("path")).not.toHaveAttribute("d", auto);
  const forced = (await toolbar.locator("path").getAttribute("d"))!;
  await page.locator(SEL.toolbarMore).click();
  const overflow = page.locator(SEL.overflowMenu).locator(button);
  await expect(overflow.locator("path")).toHaveAttribute("d", forced);
  await expect(overflow).toContainText("RLM");
});
