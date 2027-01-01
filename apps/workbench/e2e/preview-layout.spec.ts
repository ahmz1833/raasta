import { expect, test, type Locator } from "@playwright/test";
import { getValue, loadText, openWorkbench, SEL, setMode } from "./utils";

const rtlTable = ["| Key | نام محصول | قیمت |", "| --- | :---: | ---: |", "| client | مداد | 15 |"].join("\n");
const ltrTable = ["| Item | Price |", "| --- | --- |", "| دفترچهٔ یادداشت | 20 |"].join("\n");

async function headerOrder(table: Locator) {
  return table.locator("th").evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().x));
}

test("column order follows the complete header, with independent cell direction and explicit alignment", async ({
  page,
}) => {
  await openWorkbench(page, { mode: "split", width: 1130 });
  const md = rtlTable + "\n\n" + ltrTable;
  await loadText(page, md);
  for (const root of [SEL.preview, SEL.wysiwyg]) {
    if (root === SEL.wysiwyg) await setMode(page, "wysiwyg");
    const tables = page.locator(root + " table");
    await expect(tables).toHaveCount(2);
    const rtl = tables.first();
    const ltr = tables.last();
    await expect(rtl).toHaveCSS("direction", "rtl");
    await expect(ltr).toHaveCSS("direction", "ltr");
    const xs = await headerOrder(rtl);
    expect(xs[0]!).toBeGreaterThan(xs[2]!);
    const en = await headerOrder(ltr);
    expect(en[0]!).toBeLessThan(en[1]!);
    await expect(rtl.locator("td").first()).toHaveCSS("direction", "ltr");
    await expect(rtl.locator("td").nth(1)).toHaveCSS("text-align", "center");
    await expect(rtl.locator("td").last()).toHaveCSS("direction", "rtl");
    await expect(ltr.locator("td").first()).toHaveCSS("direction", "rtl");
    await expect(ltr.locator("td").last()).toHaveCSS("direction", "ltr");
    if (root === SEL.preview) {
      const rightGap = await rtl.evaluate(
        (el) => el.parentElement!.getBoundingClientRect().right - el.getBoundingClientRect().right,
      );
      expect(Math.abs(rightGap)).toBeLessThan(2);
    }
    expect(await getValue(page)).toBe(md);
  }
});

test("wide table starts on its right edge and can scroll to the final column without moving the pane", async ({
  page,
}) => {
  await openWorkbench(page, { mode: "split", width: 1120, fixture: "tables-mixed", theme: "dark" });
  const panel = page.locator(".rst-split-preview .rst-preview");
  const table = panel.locator("table").filter({ has: page.getByRole("columnheader", { name: "شناسه" }) });
  await table.scrollIntoViewIfNeeded();
  await expect(table).toHaveCSS("direction", "rtl");
  const first = table.locator("th").first();
  const last = table.locator("th").last();
  await expect(first).toBeInViewport();
  await expect(last).not.toBeInViewport();
  const bar = table.locator("..").locator(".rst-table-scroll");
  await expect(panel.locator(".rst-table-scroll").first()).toBeHidden();
  const max = await table.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(max).toBeGreaterThan(50);
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  if (await table.evaluate((el) => (el as HTMLElement).offsetHeight - el.clientHeight <= 2)) {
    await expect(bar).toBeVisible();
    await bar.press("End");
    await expect(last).toBeInViewport();
    await bar.press("Home");
    await expect(first).toBeInViewport();
    const box = (await bar.boundingBox())!;
    await page.mouse.move(box.x + box.width - 15, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 5, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(last).toBeInViewport();
    await table.evaluate((el) => (el.scrollLeft = 0));
    await expect(bar).toHaveValue("0");
  } else {
    await table.evaluate((el) => (el.scrollLeft = -el.scrollWidth));
    await expect(last).toBeInViewport();
  }
  await expect(first).toHaveText("شناسه");
});

test("collapsible callouts show the current disclosure state, including in RTL", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 1100, fixture: "callouts" });
  const root = page.locator(SEL.preview);
  const closed = root.locator('details[data-callout-fold="-"]').first();
  const open = root.locator('details[data-callout-fold="+"]').first();
  const summary = closed.locator("summary");
  await expect(summary).toHaveCSS("direction", "rtl");
  const indicator = (title: Locator) => title.evaluate((el) => getComputedStyle(el, "::after").transform);
  await expect(closed.locator(".rst-callout-body")).toBeHidden();
  await expect(open.locator(".rst-callout-body")).toBeVisible();
  expect(await indicator(root.locator("div.rst-callout-title").first())).toBe("none");
  const before = await indicator(summary);
  expect(before).not.toBe("none");
  await summary.click();
  await expect(closed.locator(".rst-callout-body")).toBeVisible();
  await expect.poll(() => indicator(summary)).toBe(await indicator(open.locator("summary")));
  expect(await indicator(summary)).not.toBe(before);
  await summary.press("Enter");
  await expect(closed.locator(".rst-callout-body")).toBeHidden();
  await expect.poll(() => indicator(summary)).toBe(before);
});

test("justification is opt-in, updates live and leaves source, headings and cells alone", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", width: 1120 });
  const doc = ["# Title", "A paragraph to justify.", "این یک بند نمونه است.", rtlTable].join("\n\n");
  await loadText(page, doc);
  const toggle = (on: boolean) =>
    page.evaluate((justifyParagraphs) => window.__raasta.editor.updateOptions({ features: { justifyParagraphs } }), on);
  const paragraphs = page.locator(SEL.wysiwyg + " p");
  await expect(paragraphs).toHaveCount(2);
  await expect(paragraphs.first()).not.toHaveCSS("text-align", "justify");
  await toggle(true);
  for (const root of [SEL.wysiwyg, SEL.preview]) {
    if (root === SEL.preview) await setMode(page, "split");
    await expect(page.locator(root + " p").first()).toHaveCSS("text-align", "justify");
    await expect(page.locator(root + " p").last()).toHaveCSS("text-align", "justify");
    await expect(page.locator(root + " h1")).not.toHaveCSS("text-align", "justify");
    await expect(page.locator(root + " td").nth(1)).toHaveCSS("text-align", "center");
  }
  await expect(page.locator(SEL.sourceLine).first()).not.toHaveCSS("text-align", "justify");
  await toggle(false);
  await expect(page.locator(SEL.preview + " p").last()).not.toHaveCSS("text-align", "justify");
  await setMode(page, "wysiwyg");
  await expect(paragraphs.last()).not.toHaveCSS("text-align", "justify");
  expect(await getValue(page)).toBe(doc);
});

test("decorative icons do not determine the direction of alert titles", async ({ page }) => {
  await page.route("https://example.com/**", (route) => route.abort());
  await openWorkbench(page, { mode: "split", fixture: "jsx-components", width: 1120 });
  const title = page.locator(SEL.preview + ' [data-wb-component="Alert"] > div:first-child').first();
  await expect(title).toHaveCSS("direction", "rtl");
  await loadText(page, '<Alert type="info" title="Note">\n\nBody\n\n</Alert>');
  await expect(title).toHaveCSS("direction", "ltr");
});
