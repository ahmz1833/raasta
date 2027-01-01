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
  for (const value of ["1.3", "1.4", "1.5", "1.5"]) {
    await spacing.press("ArrowUp");
    await expect(spacing).toHaveValue(value);
  }
  for (const value of ["1.4", "1.3", "1.2", "1.1", "1", "0.9", "0.8", "0.7", "0.7"]) {
    await spacing.press("ArrowDown");
    await expect(spacing).toHaveValue(value);
  }
  await spacing.fill("0.85");
  expect(await spacing.evaluate((e: HTMLInputElement) => e.validity.valid)).toBe(true);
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

test("keeps page, zoom and settings position while updating the PDF", async ({ page }) => {
  await openWorkbench(page, {
    minimal: false,
    mode: "split",
    fixture: "math-heavy",
    params: { inspector: "0", palette: "custom" },
  });
  await page.getByRole("button", { name: "Export PDF" }).click();
  const dialog = page.getByRole("dialog", { name: "Export PDF" });
  const save = dialog.getByRole("button", { name: "Save PDF" });
  await expect(save).toBeEnabled({ timeout: 15000 });
  const radius = await page
    .locator(".rst-editor")
    .first()
    .evaluate((e) => parseFloat(getComputedStyle(e).borderRadius));
  await expect(dialog).toHaveCSS("border-radius", radius + 6 + "px");
  await dialog.getByRole("button", { name: "Next page" }).click();
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  const bar = dialog.getByRole("navigation");
  await expect(bar).toContainText("2 /");
  await expect(bar).toContainText("110%");
  const border = dialog.locator("details").filter({ hasText: "Page border" });
  const style = border.getByRole("combobox", { name: "Style" });
  const margin = border.getByRole("spinbutton", { name: "Edge margin (pt)" });
  await expect(margin).toBeDisabled();
  await expect(border.getByRole("spinbutton", { name: "Width (pt)" })).toBeDisabled();
  await expect(border.getByLabel("Color")).toBeDisabled();
  await style.selectOption("solid");
  await margin.fill("22");
  await style.selectOption("none");
  await expect(margin).toBeDisabled();
  await style.selectOption("dashed");
  await expect(margin).toHaveValue("22");
  const show = dialog.getByRole("checkbox", { name: "Show page numbers" });
  await expect(show).toBeChecked();
  await expect(dialog.getByRole("combobox", { name: "Language" })).toHaveValue("auto");
  await expect(dialog.getByRole("combobox", { name: "Format" })).toHaveValue("full");
  await show.uncheck();
  await expect(dialog.getByRole("combobox", { name: "Language" })).toBeDisabled();
  await show.check();
  await dialog.locator("aside").evaluate((e) => (e.scrollTop = e.scrollHeight));
  const position = () =>
    dialog.evaluate((root) => [root.querySelector("aside")!.scrollTop, root.querySelector("article")!.scrollTop]);
  const before = await position();
  expect(before.every((value) => value > 0)).toBe(true);
  await dialog.getByRole("combobox", { name: "Language" }).selectOption("roman");
  await dialog.getByRole("combobox", { name: "Format" }).selectOption("fraction");
  await expect(save).toBeEnabled({ timeout: 15000 });
  expect(await position()).toEqual(before);
  await expect(bar).toContainText("2 /");
  await expect(bar).toContainText("110%");
});

test("uses light, justified pages by default even when the editor is dark and start-aligned", async ({ page }) => {
  await openWorkbench(page, {
    minimal: false,
    mode: "split",
    params: { inspector: "0", theme: "dark", "f.justifyParagraphs": "0" },
  });
  await page.evaluate(() =>
    window.__raasta.editor.setValue("A paragraph with uneven lines and varying word lengths. ".repeat(10)),
  );
  await page.getByRole("button", { name: "Export PDF" }).click();
  const dialog = page.getByRole("dialog", { name: "Export PDF" });
  const theme = dialog.getByRole("group", { name: "Theme" });
  await expect(theme.getByRole("button")).toHaveCount(2);
  await expect(theme.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator('input[type=color][aria-label="Paper"]')).toHaveValue("#ffffff");
  const save = dialog.getByRole("button", { name: "Save PDF" });
  await expect(save).toBeEnabled({ timeout: 15000 });
  const justify = dialog.getByRole("combobox", { name: "Justify paragraphs" });
  const firstPage = () =>
    dialog
      .locator("canvas")
      .first()
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await expect(justify).toHaveValue("On");
  const justified = await firstPage();
  await justify.selectOption("Off");
  await expect(save).toBeEnabled({ timeout: 15000 });
  const unaligned = await firstPage();
  expect(unaligned === justified).toBe(false);
  await justify.selectOption("Follow editor");
  await expect(save).toBeEnabled({ timeout: 15000 });
  expect((await firstPage()) === unaligned).toBe(true);
  await justify.selectOption("On");
  await expect(save).toBeEnabled({ timeout: 15000 });
  expect((await firstPage()) === justified).toBe(true);
});

test("Download PDF saves the current document in one click without the viewer", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await openWorkbench(page, {
    minimal: false,
    mode: "split",
    fixture: "bidi-basics",
    params: { inspector: "0", export: "download" },
  });
  const source = await getValue(page);
  const trigger = page.getByRole("button", { name: "Download PDF" });
  const download = page.waitForEvent("download");
  await trigger.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("document.pdf");
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");
  await expect(page.locator(".rst-export-dialog,.rst-export")).toHaveCount(0);
  expect(requests.some((url) => url.includes("pdf.worker") || url.includes("/workspace-"))).toBe(false);
  await expect(trigger).toBeEnabled();
  expect(await getValue(page)).toBe(source);
});
