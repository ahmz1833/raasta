import { expect, test, type Page } from "@playwright/test";
import { SEL, focusEnd, getMode, openWorkbench, paste, setMode } from "./utils";

/** Fail the test on any dialog and remember it. */
function guardDialogs(page: Page): string[] {
  const dialogs: string[] = [];
  page.on("dialog", async (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`);
    await d.dismiss();
  });
  return dialogs;
}

/** Let async payloads (img onerror, iframes, timers) fire before asserting. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
}

async function domAudit(page: Page, scope: string) {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope);
    if (!root) return { missing: true, scripts: 0, handlers: [] as string[], badUrls: [] as string[], embeds: 0 };
    const handlers: string[] = [];
    const badUrls: string[] = [];
    const urlAttrs = ["href", "src", "action", "formaction", "data", "xlink:href", "poster", "srcdoc", "background"];
    for (const el of root.querySelectorAll("*")) {
      for (const attr of el.getAttributeNames()) {
        if (/^on/i.test(attr)) handlers.push(`${el.tagName.toLowerCase()}[${attr}]`);
        if (urlAttrs.includes(attr.toLowerCase())) {
          const v = (el.getAttribute(attr) ?? "").replace(/[\u0000- ]/g, "");
          if (/^(javascript|vbscript|data:text\/html)/i.test(v) || attr === "srcdoc") badUrls.push(`${el.tagName.toLowerCase()}[${attr}=${v.slice(0, 40)}]`);
        }
        if (attr === "style" && /javascript:|expression\(/i.test(el.getAttribute(attr) ?? "")) badUrls.push(`${el.tagName.toLowerCase()}[style]`);
      }
    }
    // Islands render payload *source* inside CodeMirror as text; those are not live elements.
    const live = (sel: string) => [...root.querySelectorAll(sel)].filter((e) => !e.closest(".cm-editor")).length;
    return {
      missing: false,
      scripts: live("script"),
      handlers,
      badUrls,
      embeds: live("iframe, object, embed, frame, frameset, base, meta[http-equiv]"),
    };
  }, scope);
}

async function expectClean(page: Page, scope: string, dialogs: string[]) {
  await settle(page);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(dialogs).toEqual([]);
  const audit = await domAudit(page, scope);
  expect(audit.missing, `${scope} not found`).toBe(false);
  expect(audit.scripts).toBe(0);
  expect(audit.handlers).toEqual([]);
  expect(audit.badUrls).toEqual([]);
  expect(audit.embeds).toBe(0);
}

test.describe("XSS vectors never execute", () => {
  for (const fixture of ["xss-vectors", "xss-expressions"]) {
    test(`${fixture} in source mode`, async ({ page }) => {
      const dialogs = guardDialogs(page);
      await openWorkbench(page, { mode: "source", preset: "cms", fixture });
      await expect(page.locator(SEL.source)).toBeVisible();
      await expectClean(page, SEL.root, dialogs);
    });

    test(`${fixture} in wysiwyg mode (forced if blocked)`, async ({ page }) => {
      const dialogs = guardDialogs(page);
      await openWorkbench(page, { mode: "source", preset: "cms", fixture });
      const res = await setMode(page, "wysiwyg");
      if (!res.ok) await setMode(page, "wysiwyg", true);
      expect(await getMode(page)).toBe("wysiwyg");
      await expect(page.locator(SEL.wysiwyg)).toBeVisible();
      await expectClean(page, SEL.root, dialogs);
    });

    test(`${fixture} in split preview`, async ({ page }) => {
      const dialogs = guardDialogs(page);
      await openWorkbench(page, { mode: "split", preset: "cms", fixture, width: 1200 });
      await expect(page.locator(SEL.preview)).toBeVisible();
      await expectClean(page, SEL.preview, dialogs);
      await expectClean(page, SEL.root, dialogs);
    });
  }

  test("javascript: links are neutralized and do not navigate when clicked", async ({ page }) => {
    const dialogs = guardDialogs(page);
    await openWorkbench(page, { mode: "split", preset: "cms", width: 1200 });
    await page.evaluate(() => window.__raasta.loadSource("[پیوند خطرناک](javascript:window.__xss=true)\n\n[JaVaScRiPt](JaVaScRiPt:window.__xss=true)\n"));
    const links = page.locator(`${SEL.preview} a`);
    const n = await links.count();
    for (let i = 0; i < n; i++) await links.nth(i).click({ modifiers: [] }).catch(() => {});
    await expectClean(page, SEL.root, dialogs);
    expect(page.url()).toContain("localhost");
  });

  test("pasting malicious HTML into WYSIWYG does not execute or persist handlers", async ({ page }) => {
    const dialogs = guardDialogs(page);
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
    await focusEnd(page, "wysiwyg");
    await paste(page, {
      html: `<p>متن امن</p><img src="x" onerror="window.__xss=true"><script>window.__xss=true</script><a href="javascript:window.__xss=true">پیوند</a><svg onload="window.__xss=true"></svg><iframe src="javascript:window.__xss=true"></iframe>`,
      text: "متن امن",
    });
    await expect(page.locator(SEL.wysiwyg)).toContainText("متن امن");
    await expectClean(page, SEL.root, dialogs);
    const v = await page.evaluate(() => window.__raasta.editor.getValue());
    expect(v).not.toMatch(/onerror|onload|<script|javascript:/i);
  });

  test("component props with on* strings are not turned into handlers", async ({ page }) => {
    const dialogs = guardDialogs(page);
    await openWorkbench(page, { mode: "wysiwyg", preset: "cms" });
    await page.evaluate(() => window.__raasta.loadSource('<Alert type="info" title="x" onClick="window.__xss=true" onmouseover="window.__xss=true">\n\nمتن\n\n</Alert>\n'));
    const comp = page.locator(`${SEL.wysiwyg} .rst-component[data-component="Alert"]`);
    if (await comp.count()) {
      await comp.first().hover();
      await comp.first().click();
    }
    await expectClean(page, SEL.root, dialogs);
  });
});
