import { expect, test, type Page } from "@playwright/test";
import { SEL, expectValue, focusEnd, loadText, openWorkbench } from "./utils";

const DOC = [
  "# سلام دنیا", // 1
  "## Hello world", // 2
  "- مورد اول", // 3
  "- English item", // 4
  "1. شماره یک", // 5
  "- [ ] کار انجام‌نشده", // 6
  "- [ ] Task then فارسی", // 7
  "> نقل قول فارسی", // 8
  "> English quote", // 9
  "**پررنگ** در آغاز خط", // 10
  "«گیومه» در آغاز خط", // 11
  "123 عدد در آغاز خط", // 12
  "", // 13
  "```js", // 14
  "// توضیح فارسی در کد", // 15
  'const x = "سلام";', // 16
  "```", // 17
  "", // 18
  "| ستون | Column |", // 19
  "|---|---|", // 20
  "| فارسی | English |", // 21
  "| English | فارسی |", // 22
  "", // 23
  "سطر فارسی", // 24
  "", // 25 — empty line after Persian
  "",
].join("\n");

async function lineDirections(page: Page): Promise<Array<{ text: string; dir: string }>> {
  return page.locator(SEL.sourceLine).evaluateAll((lines) =>
    lines.map((l) => ({ text: l.textContent ?? "", dir: getComputedStyle(l).direction })),
  );
}

test.describe("source mode line direction", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { mode: "source" });
    await loadText(page, DOC);
    await expect(page.locator(SEL.sourceLine).first()).toBeVisible();
  });

  test("markdown prefixes are skipped when detecting direction", async ({ page }) => {
    const dirs = await lineDirections(page);
    const at = (n: number) => dirs[n - 1]!;
    expect(at(1)).toEqual({ text: "# سلام دنیا", dir: "rtl" });
    expect(at(2).dir).toBe("ltr");
    expect(at(3).dir).toBe("rtl");
    expect(at(4).dir).toBe("ltr");
    expect(at(5).dir).toBe("rtl");
    expect(at(6).dir).toBe("rtl");
    expect(at(7).dir).toBe("rtl");
    expect(at(8).dir).toBe("rtl");
    expect(at(9).dir).toBe("ltr");
    expect(at(10).dir).toBe("rtl");
    expect(at(11).dir).toBe("rtl");
    expect(at(12).dir).toBe("rtl");
  });

  test("code fence lines are always ltr, even with Persian comments", async ({ page }) => {
    const dirs = await lineDirections(page);
    for (const n of [14, 15, 16, 17]) expect(dirs[n - 1], `line ${n}`).toMatchObject({ dir: "ltr" });
  });

  test("all rows of a table share one direction", async ({ page }) => {
    const dirs = await lineDirections(page);
    const rows = [19, 20, 21, 22].map((n) => dirs[n - 1]!.dir);
    expect(new Set(rows).size, JSON.stringify(rows)).toBe(1);
  });

  test("an empty line uses the configured fallback independently of the preceding Persian line", async ({ page }) => {
    const dirs = await lineDirections(page);
    expect(dirs[23]!.dir).toBe("rtl");
    expect(dirs[24]).toEqual({ text: "", dir: "ltr" });
    await page.evaluate(() => window.__raasta.editor.updateOptions({ dir: "rtl" }));
    expect((await lineDirections(page))[24]).toEqual({ text: "", dir: "rtl" });
  });

  test("a newly typed Persian line becomes rtl and an English one ltr", async ({ page }) => {
    await focusEnd(page, "source");
    // Headings, not list items, so markdown list continuation on Enter can't interfere.
    await page.keyboard.type("### عنوان تازه");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("## New English heading");
    await expectValue(page, (v) => v.includes("\n## New English heading"));
    const dirs = await lineDirections(page);
    expect(dirs.find((d) => d.text.startsWith("### عنوان تازه"))?.dir).toBe("rtl");
    expect(dirs.find((d) => d.text.startsWith("## New English"))?.dir).toBe("ltr");
  });
});
