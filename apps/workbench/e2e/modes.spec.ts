import { expect, test } from "@playwright/test";
import { fixtures } from "../../../fixtures/index";
import { SEL, expectValue, focusEnd, getMode, getValue, openWorkbench, setFixture, setMode, surface } from "./utils";

const valid = fixtures.filter((f) => !f.expectsErrors);

test.describe("lossless mode switching @slow", () => {
  for (const f of valid) {
    test(`${f.id}: wysiwyg → source → wysiwyg is byte-identical`, async ({ page }) => {
      if (f.id === "long-article") test.slow();
      await openWorkbench(page, { mode: "wysiwyg", fixture: f.id });
      const original = await page.evaluate((id) => window.__raasta.fixtures[id]!, f.id);
      expect(await getValue(page), "after load").toBe(original);
      const toSource = await setMode(page, "source");
      expect(toSource.ok).toBe(true);
      await expect(surface(page, "source")).toBeVisible();
      expect(await getValue(page), "in source").toBe(original);
      const back = await setMode(page, "wysiwyg");
      expect(back.ok, JSON.stringify(back.diagnostics.slice(0, 3))).toBe(true);
      expect(await getValue(page), "back in wysiwyg").toBe(original);
      expect(await page.evaluate(() => window.__raasta.editor.isDirty())).toBe(false);
    });

    test(`${f.id}: source → split → wysiwyg is byte-identical`, async ({ page }) => {
      if (f.id === "long-article") test.slow();
      await openWorkbench(page, { mode: "source", fixture: f.id, width: 1200 });
      const original = await page.evaluate((id) => window.__raasta.fixtures[id]!, f.id);
      expect((await setMode(page, "split")).ok).toBe(true);
      expect(await getValue(page)).toBe(original);
      expect((await setMode(page, "wysiwyg")).ok).toBe(true);
      expect(await getValue(page)).toBe(original);
    });
  }
});

test.describe("mode switching UI", () => {
  test("Mod-/ toggles between wysiwyg and source", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", fixture: "bidi-basics" });
    await page.locator(SEL.wysiwyg).click();
    await page.keyboard.press("ControlOrMeta+Slash");
    await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", "source");
    await page.locator(SEL.source).click();
    await page.keyboard.press("ControlOrMeta+Slash");
    await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", "wysiwyg");
  });

  test("mode switcher buttons switch modes and reflect aria-pressed", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms", fixture: "bidi-basics", width: 1200 });
    for (const mode of ["source", "split", "wysiwyg"] as const) {
      await page.locator(SEL.modeButton(mode)).click();
      await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", mode);
      await expect(page.locator(SEL.modeButton(mode))).toHaveAttribute("aria-pressed", "true");
    }
  });

  test("an edit made in source shows up in wysiwyg and vice versa", async ({ page }) => {
    await openWorkbench(page, { mode: "source" });
    await focusEnd(page, "source");
    await page.keyboard.type("## عنوان از منبع");
    await setMode(page, "wysiwyg");
    await expect(page.locator(`${SEL.wysiwyg} h2`)).toHaveText("عنوان از منبع");
    await page.locator(`${SEL.wysiwyg} h2`).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" ویرایش");
    await setMode(page, "source");
    await expectValue(page, (v) => v.trim() === "## عنوان از منبع ویرایش");
  });
});

test.describe("broken MDX guards", () => {
  test("broken-jsx blocks source → wysiwyg with a notice and lint markers", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms", fixture: "broken-jsx" });
    const original = await page.evaluate(() => window.__raasta.fixtures["broken-jsx"]!);
    const res = await setMode(page, "wysiwyg");
    expect(res.ok).toBe(false);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(await getMode(page)).toBe("source");
    await expect(page.locator(SEL.modeBlocked)).toBeVisible();
    await expect(page.locator(`${SEL.modeBlocked} button[data-action="force"]`)).toBeVisible();
    await expect(page.locator(".rst-source .cm-lintRange-error, .rst-source .cm-lint-marker-error").first()).toBeVisible();
    const blocked = await page.evaluate(() => window.__raasta.events.filter((e) => e.name === "modeBlocked").length);
    expect(blocked).toBeGreaterThan(0);
    expect(await getValue(page)).toBe(original);
  });

  test("clicking the wysiwyg mode button on broken MDX is refused the same way", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms", fixture: "broken-jsx" });
    await page.locator(SEL.modeButton("wysiwyg")).click();
    await expect(page.locator(SEL.modeBlocked)).toBeVisible();
    await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", "source");
  });

  test("force switches anyway, keeps broken regions as raw islands, and loses nothing", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms", fixture: "broken-jsx" });
    const original = await page.evaluate(() => window.__raasta.fixtures["broken-jsx"]!);
    await setMode(page, "wysiwyg");
    await page.locator(`${SEL.modeBlocked} button[data-action="force"]`).click();
    await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", "wysiwyg");
    await expect(page.locator(`${SEL.wysiwyg} ${SEL.island("raw")}`).first()).toBeVisible();
    expect(await getValue(page)).toBe(original);
    await expect(page.locator(SEL.modeBlocked)).toBeHidden();
  });

  test("fixing the error unblocks the switch", async ({ page }) => {
    await openWorkbench(page, { mode: "source", preset: "cms" });
    await page.evaluate(() => window.__raasta.loadSource('<Alert type="info">\n\nمتن\n'));
    expect((await setMode(page, "wysiwyg")).ok).toBe(false);
    await focusEnd(page, "source");
    await page.keyboard.type("\n</Alert>\n");
    await expect.poll(async () => (await setMode(page, "wysiwyg")).ok).toBe(true);
    await expect(page.locator(`${SEL.wysiwyg} .rst-component[data-component="Alert"]`)).toBeVisible();
  });
});

test.describe("split mode", () => {
  test("wide container: two panes, preview blocks carry data-source-line", async ({ page }) => {
    await openWorkbench(page, { mode: "split", preset: "cms", fixture: "kitchen-sink", width: 1200 });
    const split = page.locator(SEL.split);
    await expect(split).toHaveAttribute("data-collapsed", "false");
    await expect(page.locator(SEL.source)).toBeVisible();
    await expect(page.locator(SEL.preview)).toBeVisible();
    // Footnote definitions are rendered in a trailing section, out of source order by design.
    const lines = await page
      .locator(`${SEL.preview} [data-source-line]`)
      .evaluateAll((els) => els.filter((e) => !e.closest("[data-footnotes]")).map((e) => Number(e.getAttribute("data-source-line"))));
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((n) => Number.isInteger(n) && n >= 1)).toBe(true);
    // Document order of blocks follows source order.
    const sorted = [...lines].sort((a, b) => a - b);
    expect(lines).toEqual(sorted);
    const [a, b] = await Promise.all([page.locator(".rst-split .rst-source").boundingBox(), page.locator(".rst-split .rst-preview").boundingBox()]);
    expect(a!.width).toBeGreaterThan(300);
    expect(b!.width).toBeGreaterThan(300);
  });

  test("preview updates as the source is edited", async ({ page }) => {
    await openWorkbench(page, { mode: "split", preset: "cms", width: 1200 });
    await focusEnd(page, "source");
    await page.keyboard.type("## پیش‌نمایش زنده");
    await expect(page.locator(`${SEL.preview} h2`)).toHaveText("پیش‌نمایش زنده");
  });

  test("narrow container collapses split into Source/Preview tabs", async ({ page }) => {
    await openWorkbench(page, { mode: "split", preset: "cms", fixture: "bidi-basics", width: 540 });
    const split = page.locator(SEL.split);
    await expect(split).toHaveAttribute("data-collapsed", "true");
    const srcTab = page.locator('button[data-split-tab="source"]');
    const prevTab = page.locator('button[data-split-tab="preview"]');
    await expect(srcTab).toBeVisible();
    await expect(prevTab).toBeVisible();
    await prevTab.click();
    await expect(page.locator(SEL.preview)).toBeVisible();
    await expect(page.locator(SEL.source)).toBeHidden();
    await srcTab.click();
    await expect(page.locator(SEL.source)).toBeVisible();
  });

  test("resizing the container live toggles collapse without losing content", async ({ page }) => {
    await openWorkbench(page, { mode: "split", preset: "cms", fixture: "bidi-basics", width: 1200 });
    const original = await getValue(page);
    await expect(page.locator(SEL.split)).toHaveAttribute("data-collapsed", "false");
    await page.evaluate(() => window.__raasta.setWidth(540));
    await expect(page.locator(SEL.split)).toHaveAttribute("data-collapsed", "true");
    await page.evaluate(() => window.__raasta.setWidth(1200));
    await expect(page.locator(SEL.split)).toHaveAttribute("data-collapsed", "false");
    expect(await getValue(page)).toBe(original);
  });

  test("source-only preset never offers wysiwyg", async ({ page }) => {
    await openWorkbench(page, { preset: "source-only", fixture: "bidi-basics" });
    expect(await getMode(page)).toBe("source");
    await expect(page.locator(SEL.modeButton("wysiwyg"))).toHaveCount(0);
    expect((await setMode(page, "wysiwyg")).ok).toBe(false);
  });
});

test("setFixture resets the dirty flag and the round-trip baseline", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await setFixture(page, "callouts");
  expect(await page.evaluate(() => window.__raasta.editor.isDirty())).toBe(false);
  await focusEnd(page, "wysiwyg");
  await page.keyboard.type("x");
  await expect.poll(() => page.evaluate(() => window.__raasta.editor.isDirty())).toBe(true);
});
