import { expect, test } from "@playwright/test";
import { getValue, loadText, openWorkbench, SEL, setMode } from "./utils";

const fence = (code: string) => "```mermaid\n" + code + "\n```\n";
const diagram = "flowchart LR\n  A[Start] --> B[Finish]";

test("a Mermaid island updates its preview and preserves the edited fence across modes", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", locale: "en" });
  await loadText(page, fence(diagram));
  const island = page.locator(SEL.island("code"));
  await expect(island.locator("svg[role=img]")).toContainText("Finish");
  await expect(island.locator(".cm-content")).toBeHidden();
  await island.locator(".rst-mermaid-preview").click();
  await expect(island.locator(".cm-content")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(" --> C[Published]");
  await expect(island.locator("svg[role=img]")).toContainText("Published");
  await setMode(page, "split");
  await expect(page.locator(SEL.preview).locator("svg[role=img]")).toContainText("Published");
  expect((await getValue(page)).trim()).toBe(fence(diagram + " --> C[Published]").trim());
});

for (const mode of ["split", "wysiwyg"] as const) {
  const selector = mode === "split" ? SEL.preview : SEL.wysiwyg;

  test(`an invalid diagram recovers in ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, locale: "en" });
    await loadText(page, fence("unknown diagram type"));
    const root = page.locator(selector);
    await expect(root.getByRole("alert")).toContainText("Invalid Mermaid diagram");
    expect(await getValue(page)).toContain("unknown diagram type");
    await loadText(page, fence(diagram));
    await expect(root.locator("svg[role=img]")).toContainText("Finish");
    await expect(root.getByRole("alert")).toHaveCount(0);
  });

  test(`disabled Mermaid displays the fenced code in ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, params: { "f.mermaid": "0" } });
    await loadText(page, fence(diagram));
    const root = page.locator(selector);
    await expect(root).toContainText("A[Start] --> B[Finish]");
    await expect(root.locator("[data-mermaid-state]")).toHaveCount(0);
  });
}

test("Mermaid renders in both webview modes under strict CSP", async ({ page }) => {
  await page.goto("/webview.html?mode=split");
  await page.waitForFunction(() => "__raastaWebview" in window);
  await page.evaluate(() => window.__raastaWebview.ready);
  await page.evaluate((source) => window.__raastaWebview.editor!.setValue(source), fence(diagram));
  for (const [mode, selector] of [
    ["split", SEL.preview],
    ["wysiwyg", SEL.wysiwyg],
  ] as const) {
    await page.evaluate((next) => window.__raastaWebview.editor!.setMode(next), mode);
    const svg = page.locator(selector).locator("svg[role=img]");
    await expect(svg).toContainText("Finish");
    // Mermaid keeps its theme in the root's inline style, which CSP blocks unless it is set through CSSOM.
    expect(await svg.evaluate((el) => (el as SVGSVGElement).style.getPropertyValue("--_mb"))).toBeTruthy();
  }
  expect(await page.evaluate(() => window.__raastaWebview.violations)).toEqual([]);
});
