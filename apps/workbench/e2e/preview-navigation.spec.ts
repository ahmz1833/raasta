import { expect, test, type Locator, type Page } from "@playwright/test";
import { getValue, loadText, openWorkbench, SEL } from "./utils";

const cursor = (page: Page) => page.evaluate(() => window.__raasta.editor.getSelectionInfo().line);
const selection = (page: Page) => page.evaluate(() => getSelection()?.toString().trim());
const data = [
  "# Start",
  "",
  "- Parent",
  "  - هدف",
  "",
  "| Name |",
  "| --- |",
  "| Row |",
  "",
  "> Quoted",
  ">",
  "> More",
  "",
  "First line",
  "A **Second** line",
  "",
  "```txt",
  "a",
  "b",
  "```",
].join("\n");

async function selectText(target: Locator, word: string) {
  await target.evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const start = node.textContent?.indexOf(text) ?? -1;
      if (start < 0) continue;
      window.getSelection()!.setBaseAndExtent(node, start, node, start + text.length);
      return;
    }
    throw Error("Missing text " + text);
  }, word);
}

test("preview double-click reveals the source even with automatic scroll sync disabled", async ({ page }) => {
  const source = Array.from({ length: 75 }, (_, i) => "Paragraph" + i).join("\n\n");
  await openWorkbench(page, { mode: "split", width: 1100, params: { "f.scrollSync": "0" } });
  await loadText(page, source);
  const target = page.locator(SEL.preview).getByText("Paragraph62", { exact: true });
  await target.dblclick({ position: { x: 25, y: 12 } });
  await expect.poll(() => cursor(page)).toBe(125);
  await expect(page.locator(SEL.sourceLine + ".cm-activeLine")).toContainText("Paragraph62");
  await expect(page.locator(SEL.sourceLine + ".cm-activeLine")).toBeInViewport();
  await expect(target).toBeInViewport();
  await expect.poll(() => selection(page)).toBe("Paragraph62");
  expect(await getValue(page)).toBe(source);
});

test("preview selections map nested items, rows, quotes, soft breaks and code to their own lines", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 1100 });
  await loadText(page, data);
  const preview = page.locator(SEL.preview);
  await expect(preview.locator("pre")).toBeVisible();
  for (const [word, line] of [
    ["هدف", 4],
    ["Row", 8],
    ["More", 12],
    ["Second", 15],
    ["b", 19],
  ] as const) {
    await selectText(preview, word);
    await expect.poll(() => cursor(page), word).toBe(line);
    expect(await selection(page)).toBe(word);
  }
  expect(await getValue(page)).toBe(data);
});

test("a narrow preview keeps selections until switching tabs and opens source on double-click", async ({ page }) => {
  await openWorkbench(page, { mode: "split", width: 420 });
  await loadText(page, data);
  const tabs = page.locator(SEL.split);
  const preview = page.locator(SEL.preview);
  await page.locator('[data-split-tab="preview"]').click();
  await selectText(preview, "Second");
  await expect.poll(() => selection(page)).toBe("Second");
  await expect(tabs).toHaveAttribute("data-tab", "preview");
  await page.locator('[data-split-tab="source"]').click();
  await expect.poll(() => cursor(page)).toBe(15);
  await page.locator('[data-split-tab="preview"]').click();
  await preview.locator("td").first().dblclick();
  await expect(tabs).toHaveAttribute("data-tab", "source");
  await expect.poll(() => cursor(page)).toBe(8);
});

for (const width of [1100, 420])
  test(`links in a ${width}px wide preview show headings of the same document`, async ({ page }) => {
    const parts = (name: string) => Array.from({ length: 40 }, (_, i) => `## ${name} ${i + 1}\n\nText`).join("\n\n");
    const value = `[first](#the-end) [دوم](#بخش-۲)\n\n${parts("Part")}\n\n## The end!\n\n${parts("More")}\n\n## بخش ۲\n\n${parts("Last")}`;
    await openWorkbench(page, { mode: "split", width });
    await loadText(page, value);
    if (width === 420) await page.locator('[data-split-tab="preview"]').click();
    const preview = page.locator(SEL.preview);
    for (const [link, heading] of [
      ["first", "The end!"],
      ["دوم", "بخش ۲"],
    ] as const) {
      await preview.getByRole("link", { name: link }).click();
      const target = preview.getByRole("heading", { name: heading, exact: true });
      const distance = () =>
        target.evaluate((el) => el.getBoundingClientRect().top - el.closest(".rst-preview")!.getBoundingClientRect().top);
      await expect.poll(async () => Math.abs(await distance())).toBeLessThan(60);
      if (width === 1100) await expect(page.locator(SEL.sourceLine).getByText(heading)).toBeInViewport();
      await page.locator(".rst-preview").evaluate((el) => (el.scrollTop = 0));
      await expect(preview.getByRole("link", { name: link })).toBeInViewport();
    }
  });
