import { expect, test } from "@playwright/test";
import { codeLines, nestedCode } from "../../../fixtures/code-layout";
import { expectValue, getValue, loadText, openWorkbench, SEL, setMode } from "./utils";

test("code inside RTL lists stays LTR and copies only the original text in both views", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => sessionStorage.setItem("copied", value) },
    });
  });
  await openWorkbench(page, { mode: "wysiwyg", theme: "dark", width: 1120 });
  await loadText(page, nestedCode);
  const island = page.locator(SEL.island("code"));
  const content = island.locator(".cm-content");
  await content.click();
  await expect(content).toBeFocused();
  await expect(content).toHaveCSS("caret-color", await content.evaluate((el) => getComputedStyle(el).color));
  await expect(content).not.toHaveCSS("caret-color", "rgb(0, 0, 0)");
  for (const kind of ["code", "frontmatter"] as const) {
    const block = page.locator(SEL.island(kind));
    await expect(block.locator(".cm-content")).toHaveCSS("padding-top", "14px");
    await expect(block.locator(".cm-line").first()).toHaveCSS("padding-left", "16px");
  }
  for (const block of [island, page.locator(SEL.preview + " .rst-code-block")]) {
    if (block !== island) await setMode(page, "split");
    await expect(block).toHaveCSS("direction", "ltr");
    await expect(block).toHaveCSS("text-align", "left");
    const copy = block.getByRole("button", { name: "Copy", exact: true });
    await expect(copy.locator("svg")).toBeVisible();
    await expect(copy).toHaveText("");
    await copy.click();
    await expect(block.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(codeLines.join("\n"));
    await page.evaluate(() => sessionStorage.removeItem("copied"));
  }
  const preview = page.locator(SEL.preview);
  await expect(preview.locator("li")).toHaveCSS("direction", "rtl");
  await expect(preview.locator(".rst-code-language")).toHaveText("ts");
  await expect(preview.locator("pre code")).toHaveCSS("display", "block");
  await expect(preview.locator("pre code")).toHaveCSS("border-top-width", "0px");
  await expect(preview.locator("pre code")).toHaveCSS("white-space", "pre");
  expect(await getValue(page)).toBe(nestedCode);
});

test("math, Mermaid and HTML show their rendered output until focused", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", theme: "dark", width: 840 });
  const doc = [
    "Before",
    "$$\nx^2\n$$",
    "```mermaid\ngraph TD\n  A --> B\n```",
    '<div onclick="bad()">\n\n**Safe**\n\n</div>',
    "After",
  ].join("\n\n");
  await loadText(page, doc);
  await expect(page.locator(".rst-math-preview .katex")).toBeVisible();
  await expect(page.locator(".rst-mermaid-preview svg")).toBeVisible({ timeout: 12000 });
  await expect(page.locator(".rst-html-content strong")).toHaveText("Safe");
  await expect(page.locator(".rst-html-content [onclick]")).toHaveCount(0);
  for (const kind of ["math", "code", "raw"] as const) {
    const block = page.locator(SEL.island(kind));
    const content = block.locator(".cm-content");
    await expect(block.locator(".rst-island-header")).toBeHidden();
    await expect(content).toBeHidden();
    await block.locator(".rst-island-preview").click();
    await expect(content).toBeFocused();
    await expect(block.locator(".rst-island-header")).toBeVisible();
    await page
      .locator(SEL.wysiwyg + " > p")
      .first()
      .click();
    await expect(content).toBeHidden();
  }
  expect(await getValue(page)).toBe(doc);
  const math = page.locator(SEL.island("math"));
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await expect(math.locator(".cm-content")).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type("+1");
  await page.keyboard.press("Escape");
  await expect(math.locator(".cm-content")).toBeHidden();
  await expect(math.locator("annotation")).toHaveText("x^2+1");
  expect((await getValue(page)).trim()).toBe(doc.replace("x^2", "x^2+1"));
});

test("a final display block can be dismissed, reopened and edited without inserting new paragraphs", async ({
  page,
}) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  const doc = "$$\na+b\n$$";
  await loadText(page, doc);
  const preview = page.locator(".rst-math-preview");
  const content = page.locator(".rst-island .cm-content");
  await expect(content).toBeHidden();
  await preview.focus();
  await expect(content).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(content).toBeHidden();
  await expect(preview).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(content).toBeFocused();
  await page.keyboard.press("Escape");
  expect(await getValue(page)).toBe(doc);
  await page.evaluate(() => window.__raasta.editor.updateOptions({ readOnly: true }));
  await preview.click();
  await expect(content).toBeHidden();
  await expect(preview).not.toHaveAttribute("role", "button");
});

test("component tools follow focus without stealing the caret from child text", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", width: 720 });
  await loadText(page, 'Before\n\n<Alert type="info">\n\nBody\n\n</Alert>\n\nAfter');
  const block = page.locator(".rst-component-block");
  const props = block.locator(".rst-component-props-button");
  await expect(props).toBeHidden();
  await block.locator(".rst-component-children p").click();
  await expect(props).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expectValue(page, (value) => value.includes("Body!"));
  await props.click();
  await block.locator("select").selectOption("warning");
  await block.locator('button[type="submit"]').click();
  await expectValue(page, (value) => value.includes('type="warning"') && value.includes("Body!"));
  await page
    .locator(SEL.wysiwyg + " > p")
    .last()
    .click();
  await expect(props).toBeHidden();
  await block.focus();
  await expect(props).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(block.locator(".rst-props-popover")).toBeVisible();
});

test("mode changes and disclosures honor reduced motion without delaying content", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg", width: 1100 });
  const doc = "> [!note]- Toggle\n> Body";
  await loadText(page, doc);
  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    for (const mode of ["source", "split", "wysiwyg"] as const) {
      const moving = await page.evaluate((next) => {
        window.__raasta.editor.setMode(next);
        return document.querySelector(".rst-main")!.getAnimations().length > 0;
      }, mode);
      expect(moving).toBe(!reduced);
      if (mode !== "split") continue;
      const details = page.locator(SEL.preview + " details");
      await expect(details).toBeVisible();
      const motion = await details.evaluate((el) => {
        const summary = el.querySelector("summary")!;
        return getComputedStyle(summary, "::after").transitionDuration;
      });
      expect(motion === "0s").toBe(reduced);
      await details.locator("summary").press("Enter");
      await expect(details.locator(".rst-callout-body")).toBeVisible();
      await details.locator("summary").press("Space");
      await expect(details.locator(".rst-callout-body")).toBeHidden();
    }
  }
  expect(await getValue(page)).toBe(doc);
});
