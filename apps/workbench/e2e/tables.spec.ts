import { expect, test, type Page } from "@playwright/test";
import { SEL, expectValue, focusEnd, loadText, openWorkbench } from "./utils";

const W = SEL.wysiwyg;

async function tableShape(page: Page) {
  return page.locator(`${W} table`).first().evaluate((t: HTMLTableElement) => ({
    rows: t.rows.length,
    cols: t.rows[0]?.cells.length ?? 0,
  }));
}

/** Value rows that look like GFM table rows. */
const tableRows = (v: string) => v.split("\n").filter((l) => /^\s*\|.*\|\s*$/.test(l));

test.describe("tables (WYSIWYG)", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
  });

  test("`| a | b |` + Enter creates a 2-column table", async ({ page }) => {
    await focusEnd(page, "wysiwyg");
    await page.keyboard.type("| الف | ب |");
    await page.keyboard.press("Enter");
    await expect(page.locator(`${W} table`)).toHaveCount(1);
    expect((await tableShape(page)).cols).toBe(2);
    const v = await expectValue(page, (x) => tableRows(x).length >= 2);
    expect(tableRows(v)[0]).toMatch(/^\|\s*الف\s*\|\s*ب\s*\|$/);
    expect(tableRows(v)[1]).toMatch(/^\|\s*:?-+:?\s*\|\s*:?-+:?\s*\|$/);
  });

  test("Tab traverses cells and adds a row at the end", async ({ page }) => {
    await focusEnd(page, "wysiwyg");
    await page.evaluate(() => window.__raasta.editor.exec("table", { rows: 2, cols: 2 }));
    await expect(page.locator(`${W} table`)).toHaveCount(1);
    const start = await tableShape(page);
    await page.locator(`${W} table th, ${W} table td`).first().click();
    for (const cell of ["نام", "Name", "علی", "Ali"]) {
      await page.keyboard.type(cell);
      await page.keyboard.press("Tab");
    }
    // Tab in the last cell appended a row and moved into it.
    await expect.poll(async () => (await tableShape(page)).rows).toBe(start.rows + 1);
    await page.keyboard.type("تازه");
    const v = await expectValue(page, (x) => x.includes("تازه"));
    const rows = tableRows(v);
    expect(rows[0]).toMatch(/نام\s*\|\s*Name/);
    expect(rows[2]).toMatch(/علی\s*\|\s*Ali/);
    expect(rows[3]).toMatch(/تازه/);
    // Shift+Tab moves back without adding rows.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    expect((await tableShape(page)).rows).toBe(start.rows + 1);
  });

  test("table controls appear in a table and column commands work", async ({ page }) => {
    await loadText(page, "| الف | ب |\n| --- | --- |\n| ۱ | ۲ |\n");
    await page.locator(`${W} td`).first().click();
    await expect(page.locator(SEL.tableControls)).toBeVisible();
    await page.evaluate(() => window.__raasta.editor.exec("addColumnAfter"));
    expect((await tableShape(page)).cols).toBe(3);
    // Header + one body row to start with.
    await page.evaluate(() => window.__raasta.editor.exec("addRowAfter"));
    expect((await tableShape(page)).rows).toBe(3);
    await page.evaluate(() => window.__raasta.editor.exec("deleteColumn"));
    expect((await tableShape(page)).cols).toBe(2);
    await page.evaluate(() => window.__raasta.editor.exec("deleteRow"));
    expect((await tableShape(page)).rows).toBe(2);
    const v = await page.evaluate(() => window.__raasta.editor.getValue());
    expect(v.split("\n").filter((l) => l.startsWith("|"))).toHaveLength(3);
  });

  test("column alignment serializes as :---: / ---:", async ({ page }) => {
    await loadText(page, "| الف | ب |\n| --- | --- |\n| ۱ | ۲ |\n");
    await page.locator(`${W} td`).first().click();
    await page.evaluate(() => window.__raasta.editor.exec("alignColumn", { align: "center" }));
    await expectValue(page, (v) => /^\|\s*:-+:\s*\|\s*-+\s*\|$/m.test(v), "first column centered");
    await page.locator(`${W} td`).nth(1).click();
    await page.evaluate(() => window.__raasta.editor.exec("alignColumn", { align: "right" }));
    await expectValue(page, (v) => /^\|\s*:-+:\s*\|\s*-+:\s*\|$/m.test(v), "second column right-aligned");
  });

  test("cells pick their own direction (mixed RTL/LTR)", async ({ page }) => {
    await loadText(page, "| ستون | Column |\n| --- | --- |\n| فارسی | English text |\n| English text | فارسی |\n");
    const dirs = await page.locator(`${W} td`).evaluateAll((cells) => cells.map((c) => [c.textContent?.trim(), getComputedStyle(c).direction]));
    expect(dirs).toEqual([
      ["فارسی", "rtl"],
      ["English text", "ltr"],
      ["English text", "ltr"],
      ["فارسی", "rtl"],
    ]);
  });

  test("tables-mixed fixture renders every table", async ({ page }) => {
    const src = await page.evaluate(() => {
      window.__raasta.setFixture("tables-mixed");
      return window.__raasta.fixtures["tables-mixed"]!;
    });
    const expected = src.split("\n").filter((l) => /^\|?\s*:?-{3,}:?\s*\|/.test(l)).length;
    await expect(page.locator(`${W} table`)).toHaveCount(expected);
  });
});
