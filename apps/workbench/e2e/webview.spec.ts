import { expect, test, type Page } from "@playwright/test";
import type { EditorController } from "@raasta/core";
import { caret } from "./utils";

declare global {
  interface Window {
    __raastaWebview: {
      editor: EditorController | null;
      ready: Promise<void>;
      violations: Array<{ directive: string; blocked: string; sample: string; source: string }>;
      posted: Array<{ type: string; text?: string }>;
      externalEdit(kind: "append" | "prepend"): void;
    };
  }
}

const impl = process.env.RAASTA_E2E_IMPL ? `&impl=${process.env.RAASTA_E2E_IMPL}` : "";

function trackCsp(page: Page): string[] {
  const messages: string[] = [];
  page.on("console", (m) => {
    if (/Content[- ]Security[- ]Policy|CSP/i.test(m.text())) messages.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => messages.push(`pageerror: ${e.message}`));
  return messages;
}

async function openWebview(page: Page, query: string) {
  await page.goto(`/webview.html?${query}${impl}`);
  await page.waitForFunction(() => "__raastaWebview" in window);
  await page.evaluate(() => window.__raastaWebview.ready);
  await expect(page.locator(".rst-editor")).toBeVisible();
}

test.describe("VS Code webview simulation (strict CSP)", () => {
  test("the CSP meta is strict", async ({ page }) => {
    await page.goto(`/webview.html?fixture=bidi-basics${impl}`);
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toMatch(/style-src [^;]*'self'/);
  });

  for (const fixture of ["bidi-basics", "math-heavy", "jsx-components", "readme-md"]) {
    test(`${fixture} renders in every mode without CSP violations`, async ({ page }) => {
      const csp = trackCsp(page);
      await openWebview(page, `fixture=${fixture}`);
      for (const mode of ["wysiwyg", "source", "split", "wysiwyg"] as const) {
        await page.evaluate((m) => window.__raastaWebview.editor!.setMode(m, { force: true }), mode);
        await expect(page.locator(".rst-editor")).toHaveAttribute("data-mode", mode);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      }
      expect(await page.evaluate(() => window.__raastaWebview.violations)).toEqual([]);
      expect(csp).toEqual([]);
    });
  }

  test("editor stylesheet applies under CSP and picks up VS Code theme variables", async ({ page }) => {
    await openWebview(page, "fixture=bidi-basics");
    const root = page.locator(".rst-editor");
    // Container queries only exist if the editor's CSS was actually applied.
    await expect(root).toHaveCSS("container-type", "inline-size");
    expect(await root.evaluate((el) => getComputedStyle(el).getPropertyValue("--rst-bg").trim())).toBe("#1f1f1f");
    await expect(root).toHaveCSS("background-color", "rgb(31, 31, 31)");
    await page.locator("[data-wb=toggle-vscode-theme]").click();
    await expect(root).toHaveCSS("background-color", "rgb(255, 255, 255)");
  });

  test("edits are posted to the extension host", async ({ page }) => {
    await openWebview(page, "fixture=bidi-basics&mode=wysiwyg");
    await page.locator(".rst-wysiwyg .ProseMirror[contenteditable] p").first().click();
    await page.keyboard.type("x");
    await expect.poll(() => page.evaluate(() => window.__raastaWebview.posted.filter((m) => m.type === "edit").length)).toBeGreaterThan(0);
  });

  for (const mode of ["wysiwyg", "source"] as const) {
    test(`external edits keep the caret in an untouched block (${mode})`, async ({ page }) => {
      await openWebview(page, `fixture=bidi-basics&mode=${mode}`);
      // Line 3 of bidi-basics is a plain Persian paragraph; place the caret without mouse races.
      await page.evaluate(() => {
        window.__raastaWebview.editor!.focus();
        window.__raastaWebview.editor!.getEngine()!.setCursorLine(3);
      });
      await expect.poll(async () => (await caret(page)).text.startsWith("راستا یک")).toBe(true);
      expect((await caret(page)).offset).toBe(0);
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
      const before = await caret(page);
      const lineBefore = await page.evaluate(() => window.__raastaWebview.editor!.getSelectionInfo().line);
      expect(before.offset).toBe(4);

      await page.evaluate(() => window.__raastaWebview.externalEdit("append"));
      await expect.poll(() => page.evaluate(() => window.__raastaWebview.editor!.getValue())).toContain("git pull");
      expect(await caret(page)).toEqual(before);
      expect(await page.evaluate(() => window.__raastaWebview.editor!.getSelectionInfo().line)).toBe(lineBefore);
      expect(await page.evaluate(() => !!document.activeElement?.closest(".rst-editor"))).toBe(true);

      await page.evaluate(() => window.__raastaWebview.externalEdit("prepend"));
      await expect.poll(() => page.evaluate(() => window.__raastaWebview.editor!.getValue())).toMatch(/^> ویرایش بیرونی/);
      // Two lines were inserted above: same block, same offset, shifted line.
      expect(await caret(page)).toEqual(before);
      expect(await page.evaluate(() => window.__raastaWebview.editor!.getSelectionInfo().line)).toBe(lineBefore + 2);
      expect(await page.evaluate(() => window.__raastaWebview.editor!.isDirty())).toBe(false);
    });
  }
});
