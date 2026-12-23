import { expect, test, type Page } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench, setMode, surface } from "./utils";

const text = Array.from({ length: 40 }, (_, i) => `## Part ${i}\n\nسلام world ${i}\n\n- one \`code\`\n- two\n`).join("\n");
const layout = (page: Page, value: object) => page.evaluate((l) => window.__raasta.editor.updateOptions({ layout: l }), value);
const style = (page: Page, selector: string, name: string) =>
  page.locator(selector).first().evaluate((el, n) => getComputedStyle(el).getPropertyValue(n), name);

for (const mode of ["wysiwyg", "source"] as const) {
  test(`zoom and spacing keep the caret, scroll position and undo in ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode });
    await layout(page, { height: "400px" });
    await loadText(page, text);
    await focusEnd(page, mode);
    await page.keyboard.type("!");
    const edited = await getValue(page);
    const scroller = page.locator(mode === "source" ? ".cm-scroller" : ".rst-wysiwyg").first();
    await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
    const top = () => page.evaluate(() => window.__raasta.editor.getEngine()!.getTopLine());
    await page.waitForTimeout(200);
    const before = await top();
    expect(before).toBeGreaterThan(20);
    await layout(page, { zoom: 1.5, lineSpacing: 0.8 });
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThanOrEqual(6);
    await expect(surface(page, mode)).toBeFocused();
    await page.keyboard.type("?");
    expect(await getValue(page)).toBe(edited.replace("!", "!?"));
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await getValue(page)).not.toContain("!");
  });
}

test("zoom and spacing scale the document alike in visual mode and the preview, not the toolbar", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, text);
  const toolbar = await page.locator(".rst-toolbar").evaluate((el) => el.getBoundingClientRect().height);
  const size = parseFloat(await style(page, ".ProseMirror", "font-size"));
  const gap = parseFloat(await style(page, ".ProseMirror > p", "margin-top"));
  await layout(page, { zoom: 1.5, lineSpacing: 0.8 });
  const visual = [".ProseMirror", ".ProseMirror > p", ".ProseMirror > ul"];
  const read = (list: string[]) =>
    Promise.all(list.map(async (s) => [await style(page, s, "font-size"), await style(page, s, "line-height"), await style(page, s, "margin-top")]));
  const seen = await read(visual);
  expect(parseFloat(seen[0]![0]!)).toBeCloseTo(size * 1.5, 1);
  expect(parseFloat(seen[1]![2]!)).toBeCloseTo(gap * 1.5 * 0.8, 1);
  expect(await page.locator(".rst-toolbar").evaluate((el) => el.getBoundingClientRect().height)).toBe(toolbar);
  await setMode(page, "split");
  const preview = await read([`${SEL.root} .rst-content`, ".rst-content > p", ".rst-content > ul"]);
  expect(preview.slice(1)).toEqual(seen.slice(1));
});

test("document fonts leave the toolbar alone and keep the theme's fonts behind them", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, text);
  const toolbar = await style(page, ".rst-toolbar", "font-family");
  await layout(page, { fontFamily: "Georgia", codeFontFamily: "Courier" });
  for (const [mode, body, code] of [
    ["wysiwyg", ".ProseMirror p", ".ProseMirror code"],
    ["split", ".rst-content p", ".rst-content code"],
    ["source", ".rst-toolbar", ".cm-line"],
  ] as const) {
    await setMode(page, mode);
    if (mode !== "source") expect(await style(page, body, "font-family")).toMatch(/^Georgia, .*Vazirmatn/);
    expect(await style(page, code, "font-family")).toMatch(/^Courier, .*monospace/);
    expect(await style(page, ".rst-toolbar", "font-family")).toBe(toolbar);
  }
});
