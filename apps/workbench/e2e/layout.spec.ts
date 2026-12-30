import { expect, test, type Page } from "@playwright/test";
import { SEL, openWorkbench } from "./utils";

const PRESETS = ["cms", "obsidian", "typora", "compact", "source-only"] as const;

async function overflowReport(page: Page) {
  return page.evaluate((rootSel) => {
    const root = document.querySelector(rootSel) as HTMLElement;
    const rb = root.getBoundingClientRect();
    const offenders: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(".rst-toolbar > *, .rst-toolbar button, .rst-statusbar > *, .rst-mode-switch")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      // Items scrolled out of a deliberately scrollable toolbar are not overflow.
      const scroller = el.closest(".rst-toolbar") as HTMLElement | null;
      if (scroller && /auto|scroll/.test(getComputedStyle(scroller).overflowX)) continue;
      if (r.left < rb.left - 1 || r.right > rb.right + 1) offenders.push(`${el.className || el.tagName} [${Math.round(r.left)}, ${Math.round(r.right)}]`);
    }
    return {
      offenders,
      rootScroll: root.scrollWidth - root.clientWidth,
      docScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      width: rb.width,
    };
  }, SEL.root);
}

test.describe("presets", () => {
  test("cms: full toolbar with mode switcher and status bar", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", width: 1200 });
    const tb = page.locator(SEL.toolbar);
    await expect(tb).toBeVisible();
    for (const cmd of ["undo", "bold", "italic", "heading", "link", "bulletList", "table", "codeBlock", "mathBlock", "insertZwnj", "toggleDir"]) {
      await expect(tb.locator(`button[data-command="${cmd}"]`), cmd).toHaveCount(1);
    }
    await expect(page.locator(".rst-mode-switch")).toBeVisible();
    await expect(page.locator(SEL.statusbar)).toBeVisible();
    await expect(page.locator(SEL.toolbarMore)).toBeHidden();
  });

  test("obsidian: no top toolbar, no mode switcher", async ({ page }) => {
    await openWorkbench(page, { preset: "obsidian", fixture: "bidi-basics" });
    await expect(page.locator(".rst-toolbar")).toHaveCount(0);
    await expect(page.locator(".rst-mode-switch")).toHaveCount(0);
    await expect(page.locator(SEL.root)).toHaveAttribute("data-preset", "obsidian");
  });

  test("typora: chrome-less with no status bar", async ({ page }) => {
    await openWorkbench(page, { preset: "typora", fixture: "bidi-basics" });
    await expect(page.locator(".rst-toolbar")).toHaveCount(0);
    await expect(page.locator(SEL.statusbar)).toHaveCount(0);
  });

  test("compact: single-row toolbar, wysiwyg only", async ({ page }) => {
    await openWorkbench(page, { preset: "compact", fixture: "bidi-basics", width: 768 });
    const buttons = page.locator(`${SEL.toolbar} button:visible`);
    expect(await buttons.count()).toBeGreaterThan(3);
    const tops = await buttons.evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(Math.max(...tops) - Math.min(...tops), `button tops ${tops}`).toBeLessThanOrEqual(2);
    await expect(page.locator(SEL.statusbar)).toHaveCount(0);
    await expect(page.locator(".rst-mode-switch")).toHaveCount(0);
  });

  test("switching preset at runtime recreates chrome", async ({ page }) => {
    await openWorkbench(page, { preset: "source-only", fixture: "bidi-basics" });
    await expect(page.locator(SEL.toolbar)).toBeVisible();
    await page.evaluate(() => window.__raasta.setOptions({ preset: "obsidian" }));
    await expect(page.locator(".rst-toolbar")).toHaveCount(0);
    await page.evaluate(() => window.__raasta.setOptions({ preset: "compact" }));
    await expect(page.locator(SEL.toolbar)).toBeVisible();
    await expect(page.locator(SEL.root)).toHaveCount(1);
  });

  test("updateOptions toggles chrome live without recreating", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics" });
    await page.evaluate(() => {
      (window as unknown as { __marker: unknown }).__marker = window.__raasta.editor;
      window.__raasta.editor.updateOptions({ chrome: { statusBar: false, toolbar: "none" } });
    });
    await expect(page.locator(SEL.statusbar)).toHaveCount(0);
    await expect(page.locator(".rst-toolbar")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __marker: unknown }).__marker === window.__raasta.editor)).toBe(true);
  });

  test("updateOptions keeps focus and caret in the editing surface", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", mode: "wysiwyg" });
    await page.evaluate(() => window.__raasta.loadSource("سلام دنیا\n"));
    await page.evaluate(() => window.__raasta.editor.focus());
    await page.keyboard.press("ControlOrMeta+End");
    await page.evaluate(() => window.__raasta.editor.updateOptions({ features: { normalizePersianOnPaste: false, showInvisibles: true } }));
    expect(await page.evaluate(() => !!document.activeElement?.closest(".rst-editor"))).toBe(true);
    await page.keyboard.type("!");
    expect((await page.evaluate(() => window.__raasta.editor.getValue())).trim()).toBe("سلام دنیا!");
  });
});

test.describe("container widths", () => {
  for (const preset of PRESETS) {
    test(`${preset} at 360px: nothing overflows the frame`, async ({ page }) => {
      await openWorkbench(page, { preset, fixture: "kitchen-sink", width: 360 });
      await expect(page.locator(SEL.root)).toHaveAttribute("data-container", "narrow");
      const r = await overflowReport(page);
      expect(r.offenders, r.offenders.join("\n")).toEqual([]);
      expect(r.rootScroll).toBeLessThanOrEqual(1);
      expect(r.docScroll).toBeLessThanOrEqual(1);
    });
  }

  test("cms at 360px folds toolbar items into the overflow menu", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", width: 360 });
    const more = page.locator(SEL.toolbarMore);
    await expect(more).toBeVisible();
    await more.click();
    const menu = page.locator(SEL.overflowMenu);
    await expect(menu).toBeVisible();
    expect(await menu.locator("[data-command]").count()).toBeGreaterThan(0);
    // Running a command from the overflow menu works and closes the menu.
    const first = menu.locator("[data-command]").first();
    await first.click();
    await expect(menu).toBeHidden();
  });

  test("toolbarOverflow=wrap wraps instead of folding", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", width: 360, params: { "l.toolbarOverflow": "wrap" } });
    await expect(page.locator(SEL.toolbar)).toHaveAttribute("data-overflow", "wrap");
    await expect(page.locator(SEL.toolbarMore)).toBeHidden();
    const rows = await page.locator(`${SEL.toolbar} button:visible`).evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
    expect(rows).toBeGreaterThan(1);
    const r = await overflowReport(page);
    expect(r.offenders).toEqual([]);
  });

  test("data-container tracks live resizes", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", width: 360 });
    const root = page.locator(SEL.root);
    await expect(root).toHaveAttribute("data-container", "narrow");
    await page.evaluate(() => window.__raasta.setWidth(1200));
    await expect(root).toHaveAttribute("data-container", "wide");
    await page.evaluate(() => window.__raasta.setWidth(360));
    await expect(root).toHaveAttribute("data-container", "narrow");
    await expect(page.locator(SEL.toolbarMore)).toBeVisible();
  });

  for (const width of [540, 768, 1200] as const) {
    test(`kitchen-sink at ${width}px has no horizontal page scroll in any mode`, async ({ page }) => {
      await openWorkbench(page, { preset: "cms", fixture: "kitchen-sink", width });
      for (const mode of ["wysiwyg", "source", "split"] as const) {
        await page.evaluate((m) => window.__raasta.editor.setMode(m), mode);
        await expect(page.locator(SEL.root)).toHaveAttribute("data-mode", mode);
        const r = await overflowReport(page);
        expect(r.docScroll, `${mode}`).toBeLessThanOrEqual(1);
        expect(r.offenders, `${mode}: ${r.offenders.join(", ")}`).toEqual([]);
      }
    });
  }
});

test.describe("theme isolation", () => {
  test("workbench styles do not leak into the editor; --rst-* overrides do apply", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", minimal: false, params: { palette: "custom" } });
    const accent = await page.locator(SEL.root).evaluate((el) => getComputedStyle(el).getPropertyValue("--rst-accent").trim());
    expect(accent.toLowerCase()).toBe("#b45309");
    // No workbench rule (other than the deliberate --rst-* demo) matches anything inside the editor.
    const leaks = await page.evaluate((rootSel) => {
      const root = document.querySelector(rootSel)!;
      const out: string[] = [];
      const visit = (rules: CSSRuleList) => {
        for (const rule of rules) {
          if (rule instanceof CSSStyleRule) {
            const sel = rule.selectorText;
            if (!sel.includes("wb-") || sel.includes("rst-")) continue;
            try {
              if (root.querySelector(sel) || root.matches(sel)) out.push(sel);
            } catch {
              /* selector unsupported by querySelector */
            }
          } else if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try {
          visit(sheet.cssRules);
        } catch {
          /* cross-origin sheet */
        }
      }
      return out;
    }, SEL.root);
    expect(leaks).toEqual([]);
  });

  test("dark theme flips editor colors", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", theme: "light" });
    const light = await page.locator(SEL.root).evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.evaluate(() => window.__raasta.editor.updateOptions({ theme: "dark" }));
    await expect.poll(() => page.locator(SEL.root).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(light);
  });

  test("en locale flips UI direction but keeps content auto", async ({ page }) => {
    await openWorkbench(page, { preset: "cms", fixture: "bidi-basics", locale: "en" });
    await expect(page.locator(SEL.toolbar)).toHaveCSS("direction", "ltr");
    await page.evaluate(() => window.__raasta.editor.updateOptions({ locale: "fa" }));
    await expect(page.locator(SEL.toolbar)).toHaveCSS("direction", "rtl");
  });
});
