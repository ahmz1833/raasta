import { expect, test, type Page } from "@playwright/test";
import { SEL, focusEnd, getValue, loadText, openWorkbench, setMode, surface } from "./utils";

const optionsButton = '.rst-toolbar [data-command="sourceOptions"]';
const optionsMenu = '.rst-menu[data-menu="source-options"]';
const doc = "First line\n" + "Long line of ordinary text. ".repeat(9) + "\nLast line";

async function expectView(page: Page, defaults: boolean) {
  const count = defaults ? 1 : 0;
  await expect(page.locator(".cm-lineNumbers")).toHaveCount(count);
  await expect(page.locator(".cm-activeLine")).toHaveCount(count);
  await expect(surface(page, "source")).toHaveCSS("white-space", defaults ? /break-spaces|pre-wrap/ : "pre");
  const line = page.locator(SEL.sourceLine).nth(1);
  if (!defaults) await expect(line).not.toHaveCSS("font-family", /monospace/i);
  else await expect(line).toHaveCSS("font-family", /monospace/i);
  await expect
    .poll(() => line.evaluate((el) => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) * 2))
    .toBe(defaults);
}

for (const locale of ["en", "fa"] as const) {
  test("source view controls fit a narrow " + locale + " embed and persist through mode changes", async ({ page }) => {
    await openWorkbench(page, { mode: "source", locale, width: 340 });
    await loadText(page, doc);
    await focusEnd(page, "source");
    await expectView(page, true);
    for (const command of ["toggleLineNumbers", "toggleActiveLine", "toggleWordWrap", "toggleMonospace"]) {
      await page.locator(optionsButton).click();
      const menu = page.locator(optionsMenu);
      await expect(menu).toBeVisible();
      const box = (await menu.boundingBox())!;
      const frame = (await page.locator(SEL.root).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(frame.x);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
      const item = menu.locator('[data-command="' + command + '"]');
      await expect(item).toHaveAttribute("aria-pressed", "true");
      await item.click();
      await expect(surface(page, "source")).toBeFocused();
    }
    await expectView(page, false);
    await setMode(page, "wysiwyg");
    await page.locator(optionsButton).click();
    await expect(page.locator(optionsMenu).locator("[data-command]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await setMode(page, "split");
    await expect(page.locator(optionsButton)).toBeVisible();
    await expectView(page, false);
    expect(await getValue(page)).toBe(doc);
    expect(await page.evaluate(() => window.__raasta.editor.isDirty())).toBe(false);
  });
}

test("view flags apply on mount and update live without resetting selection or undo", async ({ page }) => {
  await openWorkbench(page, {
    mode: "source",
    width: 480,
    params: {
      "f.sourceLineNumbers": "0",
      "f.sourceActiveLine": "0",
      "f.sourceWordWrap": "0",
      "f.sourceMonospace": "0",
    },
  });
  await loadText(page, doc);
  await expectView(page, false);
  await focusEnd(page, "source");
  await page.keyboard.type("!");
  await page.evaluate(() =>
    window.__raasta.editor.updateOptions({
      features: { sourceLineNumbers: true, sourceActiveLine: true, sourceWordWrap: true, sourceMonospace: true },
    }),
  );
  await expectView(page, true);
  await expect(surface(page, "source")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => getValue(page)).toBe(doc);
});

test("the drawn source cursor follows the foreground when the theme changes", async ({ page }) => {
  await openWorkbench(page, { mode: "source", theme: "dark" });
  await loadText(page, "Cursor");
  await focusEnd(page, "source");
  const cursor = page.locator(".cm-cursor").first();
  const foreground = () => page.locator(".cm-editor").evaluate((el) => getComputedStyle(el).color);
  const dark = await foreground();
  await expect(cursor).toHaveCSS("border-left-color", dark);
  await page.evaluate(() => window.__raasta.editor.updateOptions({ theme: "light" }));
  await expect.poll(foreground).not.toBe(dark);
  await expect(cursor).toHaveCSS("border-left-color", await foreground());
});

for (const mode of ["source", "split"] as const) {
  test(mode + " places line numbers by document, toolbar, CSS and runtime configuration", async ({ page }) => {
    await openWorkbench(page, { mode, width: 1100 });
    const gutter = page.locator(".rst-source .cm-lineNumbers");
    const position = () =>
      gutter.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const outer = el.closest(".cm-editor")!.getBoundingClientRect();
        return box.left - outer.left < outer.right - box.right ? "left" : "right";
      });
    const choose = async (side: string) => {
      await page.locator(optionsButton).click();
      await page.locator(optionsMenu + ' [data-line-number-position="' + side + '"]').click();
    };
    const persian = "# API\n\nمتن فارسی طولانی\n\n```js\nlet variable = 'ignored by the gutter';\n```";
    await expect(page.locator(SEL.root)).toHaveAttribute("dir", "ltr");
    await expect(page.locator(SEL.root)).toHaveAttribute("lang", "en");
    await expect(page.locator(SEL.sourceLine).first()).toHaveCSS("direction", "ltr");
    await expect(page.locator(".rst-source")).toHaveAttribute("data-line-number-position", "auto");
    await expect.poll(position).toBe("left");
    if (mode === "split") {
      const source = await page.locator(".rst-split-source").boundingBox();
      const preview = await page.locator(".rst-split-preview").boundingBox();
      expect(source!.x).toBeLessThan(preview!.x);
    }
    await loadText(page, "123 ...");
    await expect.poll(position).toBe("left");
    await loadText(page, persian);
    await expect.poll(position).toBe("right");
    await expect(page.locator(SEL.root)).toHaveAttribute("dir", "ltr");
    await loadText(page, "");
    await expect.poll(position).toBe("left");
    await page.evaluate(() => window.__raasta.editor.updateOptions({ locale: "fa" }));
    await expect(page.locator(SEL.root)).toHaveAttribute("dir", "rtl");
    await expect.poll(position).toBe("right");
    await loadText(page, "English");
    await expect.poll(position).toBe("left");
    await loadText(page, persian);
    await expect.poll(position).toBe("right");
    await choose("left");
    await expect.poll(position).toBe("left");
    await expect(page.locator(SEL.sourceLine).nth(2)).toHaveCSS("direction", "rtl");
    await choose("right");
    await loadText(page, "English");
    await expect.poll(position).toBe("right");
    await choose("auto");
    await expect.poll(position).toBe("left");
    await page
      .locator(SEL.root)
      .evaluate((el) => (el as HTMLElement).style.setProperty("--rst-line-number-direction", "rtl"));
    await expect.poll(position).toBe("right");
    await page.evaluate(() => window.__raasta.editor.updateOptions({ layout: { lineNumberPosition: "left" } }));
    await expect.poll(position).toBe("left");
    expect(await getValue(page)).toBe("English");
    expect(await page.evaluate(() => window.__raasta.editor.isDirty())).toBe(false);
  });
}

test("typing across the document threshold changes sides without changing line direction or undo", async ({ page }) => {
  await openWorkbench(page, { mode: "source" });
  await focusEnd(page, "source");
  await page.keyboard.insertText("متن فارسی");
  const scroller = page.locator(".rst-source .cm-scroller");
  await expect(scroller).toHaveCSS("direction", "rtl");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("This line makes English the majority.");
  await expect(scroller).toHaveCSS("direction", "ltr");
  await expect(page.locator(SEL.sourceLine).first()).toHaveCSS("direction", "rtl");
  await expect(page.locator(SEL.sourceLine).last()).toHaveCSS("direction", "ltr");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => getValue(page)).not.toContain("majority");
});

test("a solid current line color does not hide the selection", async ({ page }) => {
  await openWorkbench(page, { mode: "source" });
  await loadText(page, "one          two\n\nlast");
  await page.addStyleTag({
    content:
      ".rst-editor { --rst-active-line: rgb(0, 0, 255) !important; --rst-selection: rgb(255, 0, 0) !important; }",
  });
  const line = page.locator(SEL.sourceLine).first();
  /** The painted color between the two words, and at the far end of the line. */
  const colors = async () => {
    const gap = await line.evaluate((el) => {
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
      const range = document.createRange();
      range.setStart(text, 5);
      range.setEnd(text, 11);
      const [a, b] = [range.getBoundingClientRect(), el.getBoundingClientRect()];
      return { x: (a.left + a.right) / 2 - b.left, end: b.width - 4, y: b.height / 2 };
    });
    const png = (await line.screenshot()).toString("base64");
    return page.evaluate(
      async ({ png, gap }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
        canvas.drawImage(image, 0, 0);
        return [gap.x, gap.end].map((x) => [...canvas.getImageData(x, gap.y, 1, 1).data.slice(0, 3)].join());
      },
      { png, gap },
    );
  };
  await line.click();
  await expect.poll(colors).toEqual(["0,0,255", "0,0,255"]);
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await expect.poll(colors).toEqual(["255,0,0", "0,0,255"]);
});
