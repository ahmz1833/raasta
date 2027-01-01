import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { getValue, openWorkbench } from "./utils";

test("preview and download a PDF from the current editor", async ({ page }) => {
  await openWorkbench(page, {
    minimal: false,
    mode: "split",
    fixture: "math-heavy",
    params: { inspector: "0", "l.lineSpacing": "1.2" },
  });
  const source = await getValue(page);
  await page.getByRole("button", { name: "Export PDF" }).click();
  const dialog = page.getByRole("dialog", { name: "Export PDF" });
  const spacing = dialog.getByRole("spinbutton", { name: "Line spacing" });
  await expect(spacing).toHaveValue("1.2");
  await spacing.fill("0.8");
  const save = dialog.getByRole("button", { name: "Save PDF" });
  await expect(save).toBeEnabled({ timeout: 15000 });
  await expect(dialog.locator("canvas").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await save.click();
  const bytes = await readFile(await (await download).path());
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  await dialog.getByRole("button", { name: "Close export" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await getValue(page)).toBe(source);
});
