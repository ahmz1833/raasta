import { expect, test } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench, paste, setMode } from "./utils";

for (const [language, label, direction] of [
  ["en-GB", "Getting started", "ltr"],
  ["ja", "初めての編集", "ltr"],
  ["uk", "Перші кроки", "ltr"],
  ["hi", "पहले कदम", "ltr"],
  ["he", "צעדים ראשונים", "rtl"],
  ["ar", "كتاب علي", "rtl"],
] as const) {
  test(`${language} content works across modes with an opposite-direction interface`, async ({ page }) => {
    const locale = direction === "ltr" ? "fa" : "en";
    const doc = `# ${label}\n\n1. ${label}\n2. **${label}**\n\n- [${label}](https://example.org/path)\n\n\`\`\`js\nlet n = 1;\n\`\`\``;
    await openWorkbench(page, { mode: "split", locale, width: 1200 });
    await page.evaluate((contentLanguage) => window.__raasta.editor.updateOptions({ contentLanguage }), language);
    await loadText(page, doc);
    await expect(page.locator(SEL.root)).toHaveAttribute("lang", locale);
    await expect(page.locator(SEL.source)).toHaveAttribute("lang", language);
    await expect(page.locator(".rst-source .cm-scroller")).toHaveCSS("direction", direction);
    await expect(page.locator(SEL.sourceLine).nth(1)).toHaveCSS("direction", direction);
    await expect(page.locator(SEL.sourceLine).nth(2)).toHaveCSS("direction", direction);
    await expect(page.locator(SEL.sourceLine).nth(8)).toHaveCSS("direction", "ltr");
    for (const selector of [SEL.preview, SEL.wysiwyg]) {
      if (selector === SEL.wysiwyg) await setMode(page, "wysiwyg");
      const root = page.locator(selector);
      await expect(root).toHaveAttribute("lang", language);
      await expect(root.locator("h1")).toHaveCSS("direction", direction);
      await expect(root.locator("ol li").first()).toHaveCSS("direction", direction);
      await expect(root.locator("ol li").first()).toHaveCSS("list-style-type", "decimal");
      await expect(root.locator("ul li")).toHaveCSS("direction", direction);
    }
    await setMode(page, "source");
    expect(await getValue(page)).toBe(doc);
  });
}

for (const mode of ["source", "wysiwyg"] as const) {
  test(`${mode} preserves Arabic spelling when writing Arabic in a Persian interface`, async ({ page }) => {
    await openWorkbench(page, { mode, locale: "fa" });
    await page.evaluate(() => window.__raasta.editor.updateOptions({ contentLanguage: "ar" }));
    await focusEnd(page, mode);
    await paste(page, { text: "كتاب علي" });
    await expect.poll(async () => (await getValue(page)).trim()).toBe("كتاب علي");
  });
}
