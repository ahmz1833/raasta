import { expect, test, type Locator } from "@playwright/test";
import { getValue, loadText, openWorkbench, setMode, SEL } from "./utils";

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

for (const mode of ["wysiwyg", "split"] as const) {
  test(`${mode} keeps mixed-direction markers visible under a host list reset`, async ({ page }) => {
    await openWorkbench(page, { mode, locale: "en", width: 1100 });
    await page.addStyleTag({ content: "ol, ul { list-style: none; margin: 0; padding: 0; }" });
    await loadText(page, "- Top\n  - زیرشاخهٔ بلند\n\n9999. الف\n      1. long English branch\n10000. Next");
    const root = page.locator(mode === "split" ? SEL.preview : SEL.wysiwyg);
    const items = root.locator("li");
    await expect(items).toHaveCount(5);
    for (const [index, direction] of ["ltr", "rtl", "rtl", "ltr", "ltr"].entries()) {
      await expect(items.nth(index)).toHaveCSS("direction", direction);
      await expect(items.nth(index)).toHaveCSS(
        "list-style-type",
        index === 0 ? "disc" : index === 1 ? "circle" : "decimal",
      );
    }
    await expect(root.locator('ol[start="9999"]')).toHaveAttribute("data-rst-digits", "5");
    const frame = (await root.boundingBox())!;
    expect((await lineBounds(root, "Next")).left - frame.x).toBeGreaterThan(48);
    expect(frame.x + frame.width - (await lineBounds(root, "الف")).right).toBeGreaterThan(48);
  });
}

test("the number gutter resizes on Enter and undo", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", locale: "fa" });
  await loadText(page, "99. Item");
  const list = page.locator(SEL.wysiwyg + " ol");
  await list.locator("p").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await expect(list).toHaveAttribute("data-rst-digits", "3");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(list).not.toHaveAttribute("data-rst-digits");
  await expect(list.locator("li")).toHaveCSS("list-style-type", "decimal");
});

test("inline code wraps inside its paragraph and preserves source in both directions", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 790 });
  const token = "identifier".repeat(45);
  const text = "English `" + token + "` close\n\nمتن فارسی `" + token + "` پایان";
  await loadText(page, text);
  for (const selector of [SEL.preview, SEL.wysiwyg]) {
    if (selector === SEL.wysiwyg) await setMode(page, "wysiwyg");
    const spans = page.locator(selector + " p code");
    await expect(spans).toHaveCount(2);
    for (const el of await spans.all()) {
      await expect(el).toHaveText(token);
      expect(await el.evaluate((node) => {
        const parent = node.parentElement!;
        return node.getClientRects().length > 1 && parent.scrollWidth <= parent.clientWidth + 1;
      })).toBe(true);
    }
  }
  await setMode(page, "source");
  expect(await getValue(page)).toBe(text);
});

test("a 360px embed reserves inline padding only at the start and end of long code", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWorkbench(page, { mode: "wysiwyg", locale: "en", width: "100%" });
  await loadText(page, "Long token `" + "name".repeat(150) + "` end");
  const paragraph = page.locator(SEL.wysiwyg + " p");
  await paragraph.evaluate((el) => {
    el.style.width = "286px";
    el.style.fontFamily = "system-ui, sans-serif";
    el.style.setProperty("--rst-font-mono", "monospace");
  });
  await expect(paragraph.locator("code")).toHaveCSS("box-decoration-break", "slice");
  expect(await paragraph.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
