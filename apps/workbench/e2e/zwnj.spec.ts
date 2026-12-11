import { expect, test } from "@playwright/test";
import {
  SEL,
  ZWNJ,
  expectValue,
  focusEnd,
  getValue,
  loadText,
  makeWindowScrollable,
  openWorkbench,
  scrollSnapshot,
  setFixture,
  setMode,
} from "./utils";

type Engine = "wysiwyg" | "source";
const ENGINES: Engine[] = ["wysiwyg", "source"];
const SHORTCUTS = ["Shift+Space", "ControlOrMeta+Shift+Digit2"] as const;

const LONG = Array.from({ length: 80 }, (_, i) => `پاراگراف ${i + 1} برای آزمودن پیمایش`).join("\n\n") + "\n";

for (const engine of ENGINES) {
  test.describe(`ZWNJ — ${engine}`, () => {
    for (const shortcut of SHORTCUTS) {
      test(`${shortcut} inserts U+200C between letters`, async ({ page }) => {
        await openWorkbench(page, { mode: engine });
        await focusEnd(page, engine);
        await page.keyboard.type("می");
        await page.keyboard.press(shortcut);
        await page.keyboard.type("خواهم");
        const v = await expectValue(page, (x) => x.includes("می"), "typed text present");
        expect(v.trim()).toBe(`می${ZWNJ}خواهم`);
        expect(v).not.toMatch(/می\s+خواهم/);
      });

      test(`${shortcut} does not scroll the page or the editor`, async ({ page }) => {
        await openWorkbench(page, { mode: engine });
        await page.evaluate(() => window.__raasta.setOptions({ layout: { height: "320px" } }));
        await loadText(page, LONG);
        await makeWindowScrollable(page);
        const block = page.locator(engine === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine, { hasText: "پاراگراف 3 " }).first();
        await block.click();
        await page.keyboard.press("End");
        const sel = engine === "wysiwyg" ? SEL.wysiwyg : SEL.source;
        const before = await scrollSnapshot(page, sel);
        await page.keyboard.press(shortcut);
        await expectValue(page, (v) => v.includes(`پیمایش${ZWNJ}\n`), "ZWNJ appended to paragraph 3");
        expect(await scrollSnapshot(page, sel)).toEqual(before);
      });
    }

    test("Show Invisibles marks ZWNJ characters", async ({ page }) => {
      await openWorkbench(page, { mode: engine, params: { "f.showInvisibles": "1" } });
      await loadText(page, `می${ZWNJ}خواهم کتاب${ZWNJ}ها را بخوانم\n`);
      await expect(page.locator(SEL.invisible("zwnj"))).toHaveCount(2);
      // The marker is decoration only; the document text is unchanged.
      expect(await getValue(page)).toBe(`می${ZWNJ}خواهم کتاب${ZWNJ}ها را بخوانم\n`);
      await page.evaluate(() => window.__raasta.editor.exec("toggleInvisibles"));
      await expect(page.locator(SEL.invisible("zwnj"))).toHaveCount(0);
    });

    test("status bar reports a ZWNJ next to the caret", async ({ page }) => {
      await openWorkbench(page, { mode: engine, preset: "cms" });
      await focusEnd(page, engine);
      await page.keyboard.type("کتاب");
      await page.keyboard.press("Shift+Space");
      await expect.poll(() => page.evaluate(() => window.__raasta.editor.getSelectionInfo().nearZwnj)).toBe(true);
      await expect(page.locator(`${SEL.statusbar} [data-status="zwnj"]`)).toBeVisible();
    });
  });
}

test.describe("ZWNJ next to emphasis", () => {
  test("bold word + ZWNJ suffix typed in WYSIWYG serializes as real emphasis", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg" });
    await focusEnd(page, "wysiwyg");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("کتاب");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.press("Shift+Space");
    await page.keyboard.type("ها را خواندم");
    const v = await expectValue(page, (x) => x.includes("خواندم"));
    // Whatever escaping the serializer picks, re-parsing must yield <strong>کتاب</strong> followed by ZWNJ.
    const tree = await page.evaluate((src) => window.__raasta.parse(src).tree, v);
    const para = (tree as { children: Array<{ type: string; children: Array<{ type: string; value?: string; children?: Array<{ value?: string }> }> }> }).children[0]!;
    expect(para.type).toBe("paragraph");
    expect(para.children[0]!.type, v).toBe("strong");
    expect(para.children[0]!.children?.[0]?.value).toBe("کتاب");
    expect(para.children[1]!.value?.startsWith(`${ZWNJ}ها`), v).toBe(true);
  });

  test("zwnj-emphasis fixture survives wysiwyg ↔ source byte-identically", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", fixture: "zwnj-emphasis" });
    const original = await page.evaluate(() => window.__raasta.fixtures["zwnj-emphasis"]!);
    expect(await getValue(page)).toBe(original);
    expect((await setMode(page, "source")).ok).toBe(true);
    expect(await getValue(page)).toBe(original);
    expect((await setMode(page, "wysiwyg")).ok).toBe(true);
    expect(await getValue(page)).toBe(original);
  });

  test("editing one paragraph keeps ZWNJ-emphasis lines elsewhere intact", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg" });
    const original = await setFixture(page, "zwnj-emphasis");
    const firstPara = page.locator(`${SEL.wysiwyg} p`).first();
    await firstPara.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" افزوده");
    const v = await expectValue(page, (x) => x.includes("افزوده"));
    const untouched = original.split("\n").filter((l) => /\*\*|\*[^*]/.test(l) && l.includes(ZWNJ));
    for (const line of untouched) expect(v, `line lost: ${line}`).toContain(line);
  });
});
