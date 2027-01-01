import { expect, test, type Locator } from "@playwright/test";
import { getValue, loadText, openWorkbench, SEL, setMode } from "./utils";

const python = '# شمارش واژه‌ها\ndef count_words():\n    return "می‌روم"';
const bash = '# اجرا\nfor f in *.mdx; do\n  echo "سلام"\ndone';
const documentText = ["```python", python, "```", "", "```bash", bash, "```"].join("\n");

async function colors(code: Locator) {
  await expect(code.locator(".tok-keyword").first()).toBeVisible();
  await expect(code).toHaveCSS("direction", "ltr");
  return code.evaluate((el) =>
    ["", ".tok-comment", ".tok-keyword", ".tok-string"].map(
      (selector) => getComputedStyle(selector ? el.querySelector(selector)! : el).color,
    ),
  );
}

for (const theme of ["light", "dark"] as const) {
  test(`Python and Bash tokens remain distinct in all modes in the ${theme} theme`, async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", width: 1100, theme });
    await loadText(page, documentText);
    const islands = page.locator(SEL.island("code")).locator(".cm-content");
    await expect(islands).toHaveCount(2);
    const palette = await colors(islands.first());
    expect(new Set(palette).size).toBe(4);
    expect(await colors(islands.last())).toEqual(palette);
    expect(await getValue(page)).toBe(documentText);

    await setMode(page, "split");
    for (const [id, code] of [
      ["python", python],
      ["bash", bash],
    ] as const) {
      const preview = page.locator(`${SEL.preview} pre code.language-${id}`);
      expect(await colors(preview)).toEqual(palette);
      expect(await preview.textContent()).toBe(code + "\n");
    }
    for (const keyword of ["def", "for"]) {
      const token = page.locator(SEL.sourceLine).getByText(keyword, { exact: true });
      await expect(token).toHaveCSS("color", palette[2]!);
    }
    await page
      .locator(SEL.preview + " .tok-keyword")
      .filter({ hasText: /^return$/ })
      .dblclick();
    await expect(page.locator(SEL.sourceLine + ".cm-activeLine")).toContainText("return");
    expect(await getValue(page)).toBe(documentText);
  });
}

test("changing the language updates the code island without editing its content", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, ["```text", python, "```"].join("\n"));
  const island = page.locator(SEL.island("code"));
  const language = island.locator(".rst-island-lang");
  await expect(island.locator(".tok-comment")).toHaveCount(0);
  await language.fill("py");
  await language.press("Enter");
  await expect(island.locator(".tok-comment")).toHaveText("# شمارش واژه‌ها");
  await language.fill("unknown");
  await language.press("Enter");
  await expect(island.locator(".tok-comment")).toHaveCount(0);
  expect((await getValue(page)).trim()).toBe(["```unknown", python, "```"].join("\n"));
});

for (const theme of ["light", "dark"] as const) {
  test(`fenced TypeScript uses the same token colors in each mode in ${theme} mode`, async ({ page }) => {
    await openWorkbench(page, { mode: "split", width: 1400, theme });
    const value = ["```ts{1}", "const result = client.fetch(user.id) ?? null;", "/* first", "second */", "```"].join(
      "\n",
    );
    await loadText(page, value);
    const tokens = ["keyword", "function", "propertyName", "operator", "null", "comment"];
    const colorsOf = async (root: Locator) => {
      await expect(root.locator(".tok-function").first()).toHaveText("fetch");
      return Promise.all(
        tokens.map((name) =>
          root
            .locator(".tok-" + name)
            .first()
            .evaluate((el) => getComputedStyle(el).color),
        ),
      );
    };
    const palette = await colorsOf(page.locator(SEL.preview));
    expect(new Set(palette).size).toBe(tokens.length);
    expect(await colorsOf(page.locator(".rst-source"))).toEqual(palette);
    await setMode(page, "wysiwyg");
    expect(await colorsOf(page.locator(SEL.island("code")))).toEqual(palette);
    expect(await getValue(page)).toBe(value);
  });
}
