import { labels } from "../../../fixtures/mermaid-labels";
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

for (const mode of ["split", "wysiwyg"] as const) {
  test(`mixed labels keep their reading order and diagram style follows live changes in ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, width: 1400, theme: "light", minimal: false });
    const value = fence(`flowchart LR\n A["${labels.node}"] -->|${labels.edge}| B["${labels.target}"]`);
    await loadText(page, value);
    const svg = page.locator(mode === "split" ? SEL.preview : SEL.wysiwyg).locator("svg[role=img]");
    const checkOrder = async () => {
      for (const [label, rtl] of [
        [labels.node, true],
        [labels.edge, true],
        [labels.target, false],
      ] as const) {
        const text = svg.locator("text").filter({ hasText: label });
        await expect(text).toBeVisible();
        const firstOnRight = await text.evaluate((el) => {
          const t = el as SVGTextElement;
          return t.getExtentOfChar(0).x > t.getExtentOfChar(t.getNumberOfChars() - 1).x;
        });
        expect(firstOnRight, label).toBe(rtl);
      }
      const left = await svg.getByText(labels.node).boundingBox();
      const right = await svg.getByText(labels.target).boundingBox();
      expect(left!.x).toBeLessThan(right!.x);
    };
    await checkOrder();
    const background = () => svg.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"));
    const original = await background();
    await page.locator('[data-wb-control="mermaidStyle"]').selectOption("classic");
    await expect.poll(background).not.toBe(original);
    const classic = await background();
    await page.locator('[data-wb-control="theme"]').selectOption("dark");
    await expect.poll(background).not.toBe(classic);
    await checkOrder();
    expect((await getValue(page)).trim()).toBe(value.trim());
  });
}

test("each line of a wrapped label has its own reading direction", async ({ page }) => {
  await openWorkbench(page, { mode: "split", params: { mermaidStyle: "redux-color" } });
  await loadText(page, fence(`flowchart LR\n A["${labels.wrapped}<br/>${labels.target}"]`));
  const lines = page.locator(SEL.preview).locator("svg text tspan[x]");
  await expect(lines).toHaveText([labels.wrapped, labels.target]);
  const orders = await lines.evaluateAll((elements) =>
    elements.map((el) => {
      const line = el as SVGTSpanElement;
      return line.getExtentOfChar(0).x > line.getExtentOfChar(line.getNumberOfChars() - 1).x;
    }),
  );
  expect(orders).toEqual([true, false]);
});

test("sequence messages keep package prefixes next to the Latin name in an RTL document", async ({ page }) => {
  await openWorkbench(page, { mode: "split", locale: "fa", params: { mermaidStyle: "neo" } });
  const value = fence(`sequenceDiagram\n participant A as ${labels.actor}\n A->>B: ${labels.message}`);
  await loadText(page, value);
  const svg = page.locator(SEL.preview).locator("svg[role=img]");
  const message = svg.locator("text").filter({ hasText: labels.message });
  await expect(message).toBeVisible();
  const positions = await message.evaluate((el) => {
    const text = el as SVGTextElement;
    const at = text.textContent!.indexOf("@");
    return [0, at, at + 1].map((i) => text.getExtentOfChar(i).x);
  });
  expect(positions[1]!).toBeLessThan(positions[2]!);
  expect(positions[2]!).toBeLessThan(positions[0]!);
  expect((await getValue(page)).trim()).toBe(value.trim());
});
