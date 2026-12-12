import { expect, test, type Locator } from "@playwright/test";
import { getValue, loadText, openWorkbench, SEL } from "./utils";

const bidiFixture = [
  "Intro",
  "",
  "## Layout",
  "",
  "Body",
  "",
  "- Parent",
  "  - Child",
  "  - شاخه",
  "- والد",
  "  - فرزند",
  "  - Branch",
  "- [ ] Review",
  "  - [ ] Draft",
  "- [ ] بازبینی",
  "  - [ ] پیش‌نویس",
  "",
  "> Quote",
  "",
  "End",
  "",
].join("\n");

async function lineBounds(root: Locator, label: string) {
  return root.evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.textContent?.trim() !== text) continue;
      const range = document.createRange();
      const start = node.textContent.indexOf(text);
      range.setStart(node, start);
      range.setEnd(node, start + text.length);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      return { left, right, top, bottom };
    }
    throw new Error("Missing list label: " + text);
  }, label);
}

for (const mode of ["wysiwyg", "split"] as const) {
  test(mode + " keeps each list marker and nested item on its own leading edge", async ({ page }, info) => {
    await openWorkbench(page, { mode, locale: "en", width: 1100 });
    await loadText(page, bidiFixture);
    const root = page.locator(mode === "split" ? SEL.preview : SEL.wysiwyg);
    await expect(root.getByRole("checkbox")).toHaveCount(4);
    await page.screenshot({ path: info.outputPath("list-layout.png") });
    const frame = (await root.boundingBox())!;
    for (const [direction, parent, child, switchedChild, task, subtask] of [
      ["ltr", "Parent", "Child", "Branch", "Review", "Draft"],
      ["rtl", "والد", "فرزند", "شاخه", "بازبینی", "پیش‌نویس"],
    ] as const) {
      const rtl = direction === "rtl";
      const indent = (r: { left: number; right: number }) => (rtl ? frame.x + frame.width - r.right : r.left - frame.x);
      const outer = await lineBounds(root, parent);
      const inner = await lineBounds(root, child);
      const switched = await lineBounds(root, switchedChild);
      expect(
        Math.abs(indent(switched) - indent(inner)),
        direction + " child of opposite-direction parent",
      ).toBeLessThan(4);
      const first = await lineBounds(root, task);
      const nested = await lineBounds(root, subtask);
      expect(indent(inner) - indent(outer), direction + " nested bullet").toBeGreaterThan(12);
      expect(indent(nested) - indent(first), direction + " nested task").toBeGreaterThan(12);
      expect(Math.abs(indent(outer) - indent(first)), direction + " sibling text alignment").toBeLessThan(4);
      const regular = root.locator("li").filter({ hasText: parent }).first();
      await expect(regular).not.toHaveCSS("list-style-type", "none");
      for (const [depth, bounds] of [first, nested].entries()) {
        const checkbox = root.getByRole("checkbox").nth((rtl ? 2 : 0) + depth);
        const box = (await checkbox.boundingBox())!;
        const gap = rtl ? box.x - bounds.right : bounds.left - (box.x + box.width);
        expect(gap).toBeGreaterThan(1);
        expect(gap).toBeLessThan(16);
        expect(box.y + box.height / 2).toBeGreaterThan(bounds.top);
        expect(box.y + box.height / 2).toBeLessThan(bounds.bottom);
      }
    }
    for (const selector of ["h2", "blockquote"]) {
      const gaps = await root.locator(selector).evaluate((el) => ({
        above: el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom,
        below: el.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().bottom,
      }));
      expect(gaps.above).toBeGreaterThan(gaps.below);
    }
  });
}

test("a nested checkbox toggles its Markdown and editing focus shows a frame ring", async ({ page }, info) => {
  await openWorkbench(page, { mode: "wysiwyg", locale: "en", width: 1100 });
  await loadText(page, bidiFixture);
  const surface = page.locator(SEL.wysiwyg);
  const frame = page.locator(SEL.root);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  const unfocused = await frame.evaluate((el) => getComputedStyle(el).boxShadow);
  await surface.getByText("Draft", { exact: true }).click();
  await expect(frame).not.toHaveCSS("box-shadow", unfocused);
  const checkbox = surface
    .locator("li")
    .filter({ has: page.getByText("Draft", { exact: true }) })
    .last()
    .getByRole("checkbox");
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  expect(await getValue(page)).toBe(bidiFixture.replace("[ ] Draft", "[x] Draft"));
  await page.screenshot({ path: info.outputPath("focused-task.png") });
  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
  expect(await getValue(page)).toBe(bidiFixture);
});
