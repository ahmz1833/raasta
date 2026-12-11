import { expect, test } from "@playwright/test";
import { fixtures } from "../../../fixtures/index";
import { SEL, expectValue, focusEnd, getValue, openWorkbench, setMode } from "./utils";

const mdFixtures = fixtures.filter((f) => f.format === "md");

test.describe("plain Markdown (.md) documents", () => {
  test("fixture index declares at least three .md fixtures", () => {
    expect(mdFixtures.length).toBeGreaterThanOrEqual(3);
  });

  for (const f of mdFixtures) {
    test(`${f.id}: loads as format=md and round-trips wysiwyg → source → wysiwyg byte-identically`, async ({ page }) => {
      await openWorkbench(page, { mode: "wysiwyg", preset: "cms", fixture: f.id });
      expect(await page.evaluate(() => window.__raasta.editor.getOptions().format)).toBe("md");
      const original = await page.evaluate((id) => window.__raasta.fixtures[id]!, f.id);
      expect(await getValue(page)).toBe(original);
      expect(await page.evaluate(() => window.__raasta.editor.validate().filter((d) => d.severity === "error"))).toEqual([]);
      expect((await setMode(page, "source")).ok).toBe(true);
      expect(await getValue(page)).toBe(original);
      const back = await setMode(page, "wysiwyg");
      expect(back.ok, JSON.stringify(back.diagnostics.slice(0, 3))).toBe(true);
      expect(await getValue(page)).toBe(original);
    });
  }

  test("literal {braces} and a < b produce no diagnostics in md mode", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms", fixture: "md-literals" });
    expect(await page.evaluate(() => window.__raasta.editor.validate())).toEqual([]);
    await expect(page.locator(SEL.source)).toBeVisible();
    await expect(page.locator(".rst-source .cm-lintRange-error, .rst-source .cm-lint-marker-error")).toHaveCount(0);
    expect((await setMode(page, "wysiwyg")).ok).toBe(true);
    await expect(page.locator(SEL.wysiwyg)).toContainText("{{site.title}}");
    await expect(page.locator(SEL.wysiwyg)).toContainText("a < b");
  });

  test("switching the same text to mdx surfaces the brace errors", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms", fixture: "md-literals", params: { format: "mdx" } });
    expect(await page.evaluate(() => window.__raasta.editor.getOptions().format)).toBe("mdx");
    const errors = await page.evaluate(() => window.__raasta.editor.validate().filter((d) => d.severity === "error"));
    expect(errors.length).toBeGreaterThan(0);
  });

  test("typing braces and < in md WYSIWYG serializes them unescaped", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms", params: { format: "md" } });
    await focusEnd(page, "wysiwyg");
    const typed = "سلام {name} و a < b و {{x}}";
    await page.keyboard.type(typed);
    await expectValue(page, (v) => v.trim() === typed, "md output must not escape { or <");
  });

  test("typing braces in mdx WYSIWYG serializes them safely (re-parses as text)", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms", params: { format: "mdx" } });
    await focusEnd(page, "wysiwyg");
    await page.keyboard.type("سلام {name} و a <b");
    const v = await expectValue(page, (x) => x.includes("name"));
    const res = await page.evaluate((src) => window.__raasta.parse(src), v);
    expect(res.ok, v).toBe(true);
    expect(JSON.stringify(res.tree)).toContain("{name}");
  });

  test("HTML comments and <details> stay intact as raw islands", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms", fixture: "md-html-blocks" });
    expect(await page.locator(`${SEL.wysiwyg} ${SEL.island("raw")}`).count()).toBeGreaterThan(0);
    // Editing an unrelated paragraph keeps every comment byte-identical.
    const original = await page.evaluate(() => window.__raasta.fixtures["md-html-blocks"]!);
    await page.locator(`${SEL.wysiwyg} p`, { hasText: "متن پیش از بلوک‌ها" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" افزوده");
    const v = await expectValue(page, (x) => x.includes("افزوده"));
    for (const comment of original.match(/<!--[\s\S]*?-->/g) ?? []) expect(v).toContain(comment);
  });

  test("format URL param applies to custom text", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", params: { format: "md" } });
    expect(await page.evaluate(() => window.__raasta.editor.getOptions().format)).toBe("md");
    await page.evaluate(() => window.__raasta.loadSource("<!-- note -->\n\n{literal}\n"));
    expect(await page.evaluate(() => window.__raasta.editor.validate())).toEqual([]);
  });
});
