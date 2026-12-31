import { expect, test } from "@playwright/test";
import { SEL, expectValue, focusEnd, getValue, openWorkbench } from "./utils";

const W = SEL.wysiwyg;

test.describe("Typora-style input rules (WYSIWYG)", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "typora", params: { "f.inputRules": "1" } });
    await focusEnd(page, "wysiwyg");
  });

  for (const level of [1, 2, 3] as const) {
    test(`${"#".repeat(level)} + space → h${level}`, async ({ page }) => {
      await page.keyboard.type(`${"#".repeat(level)} `);
      await expect(page.locator(`${W} h${level}`)).toHaveCount(1);
      await page.keyboard.type("عنوان");
      await expectValue(page, (v) => v.trim() === `${"#".repeat(level)} عنوان`);
    });
  }

  test("Backspace right after `# ` reverts the heading to literal text", async ({ page }) => {
    await page.keyboard.type("# ");
    await expect(page.locator(`${W} h1`)).toHaveCount(1);
    await page.keyboard.press("Backspace");
    await expect(page.locator(`${W} h1`)).toHaveCount(0);
    await expect(page.locator(`${W} p`).first()).toHaveText(/^#[\s ]$/);
    // The literal `#` must not re-parse as a heading.
    const v = await getValue(page);
    const tree = await page.evaluate((src) => window.__raasta.parse(src).tree, v);
    expect(JSON.stringify(tree)).not.toContain('"heading"');
  });

  test("> + space → blockquote", async ({ page }) => {
    await page.keyboard.type("> نقل قول");
    await expect(page.locator(`${W} blockquote`)).toHaveCount(1);
    await expectValue(page, (v) => v.trim() === "> نقل قول");
  });

  test("- + space → bullet list, Enter continues, Enter on empty item exits", async ({ page }) => {
    await page.keyboard.type("- مورد اول");
    await expect(page.locator(`${W} ul > li`)).toHaveCount(1);
    await page.keyboard.press("Enter");
    await page.keyboard.type("مورد دوم");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("پاراگراف بعدی");
    await expect(page.locator(`${W} ul > li`)).toHaveCount(2);
    await expectValue(page, (v) => v.trim() === "- مورد اول\n- مورد دوم\n\nپاراگراف بعدی");
  });

  test("1. + space → ordered list", async ({ page }) => {
    await page.keyboard.type("1. شماره یک");
    await expect(page.locator(`${W} ol > li`)).toHaveCount(1);
    await expectValue(page, (v) => v.trim() === "1. شماره یک");
  });

  test("- [ ] + space → task list item", async ({ page }) => {
    await page.keyboard.type("- [ ] کار انجام‌نشده");
    await expectValue(page, (v) => /^- \[ \] کار انجام‌نشده$/.test(v.trim()));
  });

  test("--- + Enter → horizontal rule", async ({ page }) => {
    await page.keyboard.type("متن");
    await page.keyboard.press("Enter");
    await page.keyboard.type("---");
    await page.keyboard.press("Enter");
    await expect(page.locator(`${W} hr`)).toHaveCount(1);
    await expectValue(page, (v) => /^متن\n\n(---|\*\*\*|___)\s*$/.test(v));
  });

  test("```js + Enter → code island with language", async ({ page }) => {
    await page.keyboard.type("```js");
    await page.keyboard.press("Enter");
    const island = page.locator(`${W} ${SEL.island("code")}`);
    await expect(island).toHaveCount(1);
    await expect(island.locator(".cm-editor")).toBeVisible();
    await page.keyboard.type('const s = "سلام";');
    await expectValue(page, (v) => v.trim() === '```js\nconst s = "سلام";\n```');
  });

  test("$$ + Enter → display math island", async ({ page }) => {
    await page.keyboard.type("$$");
    await page.keyboard.press("Enter");
    await expect(page.locator(`${W} ${SEL.island("math")}`)).toHaveCount(1);
    await page.keyboard.type("x^2 + y^2");
    await expectValue(page, (v) => v.trim() === "$$\nx^2 + y^2\n$$");
  });

  test("**bold** → strong mark", async ({ page }) => {
    await page.keyboard.type("متن **پررنگ** ادامه");
    await expect(page.locator(`${W} strong`)).toHaveText("پررنگ");
    await expectValue(page, (v) => v.trim() === "متن **پررنگ** ادامه");
  });

  test("*italic* → em mark", async ({ page }) => {
    await page.keyboard.type("متن *کج* ادامه");
    await expect(page.locator(`${W} em`)).toHaveText("کج");
    await expectValue(page, (v) => v.trim() === "متن *کج* ادامه");
  });

  test("`code` → inline code mark", async ({ page }) => {
    await page.keyboard.type("دستور `npm test` را اجرا کنید");
    await expect(page.locator(`${W} code`)).toHaveText("npm test");
    await expectValue(page, (v) => v.trim() === "دستور `npm test` را اجرا کنید");
  });

  test("$x^2$ → inline math node", async ({ page }) => {
    await page.keyboard.type("مقدار $x^2$ است");
    await expect(page.locator(`${W} .rst-math-inline`)).toHaveCount(1);
    await expectValue(page, (v) => v.trim() === "مقدار $x^2$ است");
  });

  test("a price like 5$ and 10$ does not become math", async ({ page }) => {
    await page.keyboard.type("قیمت 5$ و 10$ است");
    await expect(page.locator(`${W} .rst-math-inline`)).toHaveCount(0);
  });

  test("Ctrl+Z right after an input rule undoes the transformation cleanly", async ({ page }) => {
    await page.keyboard.type("> ");
    await expect(page.locator(`${W} blockquote`)).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(`${W} blockquote`)).toHaveCount(0);
    // Either the literal trigger comes back (Typora) or the whole typing group is undone (history grouping).
    await expect(page.locator(`${W} p`).first()).toHaveText(/^(>[\s\u00a0])?$/);
  });
});

test("input rules can be disabled", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", params: { "f.inputRules": "0" } });
  await focusEnd(page, "wysiwyg");
  await page.keyboard.type("# نه عنوان");
  await expect(page.locator(`${W} h1`)).toHaveCount(0);
});
