import { expect, test, type Page } from "@playwright/test";
import { getMode, getValue, loadText, openWorkbench, SEL, setMode, surface, trackErrors, type OpenOptions } from "./utils";

const BOX = ".rst-find";
const MATCH = ".rst-find-match";
const CURRENT = ".rst-find-current";

const find = (page: Page) => page.getByRole("textbox", { name: "Find", exact: true });
const replace = (page: Page) => page.getByRole("textbox", { name: "Replace", exact: true });
const count = (page: Page) => page.locator(".rst-find-count");

const TEXT = `# Apple pie

An apple a day, **apple** and pineapple.

- apple

\`\`\`js
const apple = 1;
\`\`\`
`;

async function start(page: Page, text: string, opts: OpenOptions = {}) {
  await openWorkbench(page, { ...opts, params: { height: "420px", ...opts.params } });
  await loadText(page, text);
  await surface(page, opts.mode === "wysiwyg" ? "wysiwyg" : "source").click({ position: { x: 5, y: 5 } });
}

async function search(page: Page, text: string) {
  await page.keyboard.press("ControlOrMeta+f");
  await expect(find(page)).toBeFocused();
  await page.keyboard.insertText(text);
}

for (const mode of ["wysiwyg", "source", "split"] as const) {
  test.describe(`find and replace in ${mode}`, () => {
    test("steps through matches and wraps around", async ({ page }) => {
      await start(page, TEXT, { mode });
      await page.keyboard.press("ControlOrMeta+Home");
      await search(page, "apple");
      await expect(count(page)).toHaveText("1 of 6");
      await expect(page.locator(CURRENT)).toHaveText("Apple");
      for (const n of [2, 3, 4, 5, 6, 1]) {
        await page.keyboard.press("Enter");
        await expect(count(page)).toHaveText(`${n} of 6`);
        await expect(find(page)).toBeFocused();
      }
      await page.keyboard.press("Shift+Enter");
      await expect(count(page)).toHaveText("6 of 6");
      await expect(page.locator(CURRENT)).toBeInViewport();
      // Escape goes back to the text, with the match selected.
      await page.keyboard.press("Escape");
      await expect(page.locator(BOX)).toBeHidden();
      await expect(page.locator(MATCH)).toHaveCount(0);
      await page.keyboard.insertText("pear");
      expect(await getValue(page)).toContain("const pear = 1;");
    });

    test("narrows by case, whole word and pattern", async ({ page }) => {
      await start(page, TEXT, { mode });
      await page.keyboard.press("ControlOrMeta+Home");
      await search(page, "apple");
      await page.keyboard.press("Alt+c");
      await expect(count(page)).toHaveText("1 of 5");
      await page.keyboard.press("Alt+w");
      await expect(count(page)).toHaveText("1 of 4");
      await page.keyboard.press("Alt+r");
      await find(page).fill("[a");
      await expect(count(page)).toHaveText("Invalid pattern");
      await find(page).fill("nothing here");
      await expect(count(page)).toHaveText("No results");
    });

    test("replaces one, then all, and undoes that in one step", async ({ page }) => {
      await start(page, TEXT, { mode });
      await page.keyboard.press("ControlOrMeta+Home");
      await search(page, "apple");
      await page.keyboard.press("ControlOrMeta+h");
      await expect(replace(page)).toBeFocused();
      await page.keyboard.insertText("kiwi");
      await page.keyboard.press("Enter");
      await expect(count(page)).toHaveText("1 of 5");
      const once = TEXT.replace("Apple", "kiwi");
      expect(await getValue(page)).toBe(once);
      await page.getByRole("button", { name: "Replace all" }).click();
      await expect(count(page)).toHaveText("No results");
      expect(await getValue(page)).toBe(once.replaceAll("apple", "kiwi"));
      await page.keyboard.press("Escape");
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => getValue(page)).toBe(once);
    });

    test("leaves the keys alone when it is off", async ({ page }) => {
      await start(page, TEXT, { mode, params: { "f.findReplace": "0" } });
      for (const key of ["f", "h"]) {
        const prevented = await page.evaluate((k) => {
          const e = new KeyboardEvent("keydown", {
            key: k,
            code: `Key${k.toUpperCase()}`,
            keyCode: k.toUpperCase().charCodeAt(0),
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          });
          return !document.activeElement!.dispatchEvent(e);
        }, key);
        expect(prevented).toBe(false);
      }
      await expect(page.locator(".rst-find, .cm-search")).toHaveCount(0);
      expect(await page.evaluate(() => window.__raasta.editor.openFind())).toBe(false);
    });
  });
}

test("keeps the search when the mode changes", async ({ page }) => {
  await start(page, TEXT, { mode: "wysiwyg" });
  await search(page, "apple");
  await page.keyboard.press("ControlOrMeta+/");
  expect(await getMode(page)).toBe("source");
  await expect(find(page)).toBeFocused();
  await expect(find(page)).toHaveValue("apple");
  await expect(page.locator(MATCH)).not.toHaveCount(0);
  await setMode(page, "split");
  // Over the pane that is searched, not over the preview.
  const box = (await page.locator(BOX).boundingBox())!;
  const pane = (await page.locator(".rst-split-source").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(pane.x);
  expect(box.x + box.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
});

test("starts from the selected text", async ({ page }) => {
  await start(page, "alpha beta alpha", { mode: "wysiwyg" });
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ControlOrMeta+Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("ControlOrMeta+f");
  await expect(find(page)).not.toHaveValue("");
  await expect(count(page)).toHaveText("1 of 2");
});

test("escapes the selected text when patterns are on", async ({ page }) => {
  await start(page, "f(x) + [a|b] f(x)", { mode: "source" });
  await search(page, "z");
  await page.keyboard.press("Alt+r");
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+f");
  await expect(count(page)).toHaveText("1 of 1");
});

test("opens a formula while it is the current match", async ({ page }) => {
  await start(page, "one\n\n$$\nx = one\n$$\n\ntwo\n", { mode: "wysiwyg" });
  await page.keyboard.press("ControlOrMeta+Home");
  const editor = page.locator(`${SEL.island("math")} .rst-island-editor`);
  await expect(editor).toBeHidden();
  await search(page, "one");
  await expect(editor).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(editor).toBeVisible();
  await expect(find(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(editor).toBeHidden();
});

test("follows edits in a code block while it is open", async ({ page }) => {
  const errors = trackErrors(page);
  await start(page, "```js\nlet one = one;\n```\n", { mode: "wysiwyg" });
  await search(page, "one");
  await expect(count(page)).toHaveText(/ of 2$/);
  await page.locator(`${SEL.island("code")} .cm-line`).first().click();
  await page.keyboard.press("Home");
  await page.keyboard.type("one ");
  await expect(count(page)).toHaveText("3 found");
  await expect(page.locator(MATCH)).toHaveText(["one", "one", "one"]);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("s");
  await expect(page.locator(MATCH)).toHaveText(["one", "one", "one"]);
  await page.keyboard.press("F3");
  await expect(count(page)).toHaveText("2 of 3");
  expect(errors).toEqual([]);
});

test("changes language and closes when it is turned off", async ({ page }) => {
  await start(page, TEXT, { mode: "wysiwyg" });
  await search(page, "apple");
  await page.evaluate(() => window.__raasta.editor.updateOptions({ locale: "fa" }));
  await expect(count(page)).toHaveText(/از ۶$/);
  await expect(page.locator(".rst-find input").first()).toBeFocused();
  await page.evaluate(() => window.__raasta.editor.updateOptions({ features: { findReplace: false } }));
  await expect(page.locator(BOX)).toBeHidden();
  await expect(page.locator(MATCH)).toHaveCount(0);
});

test("a line break in a replacement stays out of headings", async ({ page }) => {
  await start(page, "# a-b\n\n```txt\na-b\n```\n", { mode: "wysiwyg" });
  await search(page, "-");
  await page.keyboard.press("Alt+r");
  await page.keyboard.press("ControlOrMeta+h");
  await page.keyboard.insertText("\\n");
  await page.keyboard.press("ControlOrMeta+Alt+Enter");
  await expect.poll(() => getValue(page)).toBe("# a b\n\n```txt\na\nb\n```\n");
});

test("does not claim an exact count for a huge number of matches", async ({ page }) => {
  await start(page, "a ".repeat(10_050), { mode: "source" });
  await search(page, "a");
  await expect(count(page)).toHaveText(/ of 10,000\+$/);
});

test("never deletes an image or a line break between two words", async ({ page }) => {
  const text = "a ![pic](https://example.com/a.png) b $x$ c\n";
  await start(page, text, { mode: "wysiwyg" });
  await search(page, "a.*c|\\s+");
  await page.keyboard.press("Alt+r");
  await page.keyboard.press("ControlOrMeta+h");
  await page.keyboard.insertText("-");
  await page.keyboard.press("ControlOrMeta+Alt+Enter");
  await expect.poll(() => getValue(page)).toBe("a-![pic](https://example.com/a.png)-b-$x$-c\n");
});

test("read-only text can be searched but not replaced", async ({ page }) => {
  await start(page, TEXT, { mode: "source" });
  await page.evaluate(() => {
    window.__raasta.editor.updateOptions({ readOnly: true });
    window.__raasta.editor.openFind({ replace: true });
  });
  await expect(find(page)).toBeFocused();
  await page.keyboard.insertText("apple");
  await expect(page.locator(MATCH)).not.toHaveCount(0);
  await expect(replace(page)).toBeHidden();
});

test("scrolls to a match far away, clear of the box", async ({ page }) => {
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i}`);
  lines[250] = "target here";
  lines[20] = "target there";
  for (const mode of ["wysiwyg", "source"] as const) {
    await start(page, lines.join("\n\n"), { mode });
    await search(page, "target");
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Enter");
      await expect(page.locator(CURRENT)).toBeInViewport();
      const box = (await page.locator(BOX).boundingBox())!;
      const match = (await page.locator(CURRENT).boundingBox())!;
      const host = (await page.locator(".rst-engine-host").boundingBox())!;
      expect(match.y).toBeGreaterThanOrEqual(box.y + box.height);
      expect(match.y + match.height).toBeLessThanOrEqual(host.y + host.height);
    }
  }
});

for (const mode of ["wysiwyg", "source"] as const) {
  test(`does not cover a match on the first line in ${mode}`, async ({ page }) => {
    await start(page, `${"word ".repeat(60)}\n\nend\n`, { mode, width: 500 });
    const line = page.locator(mode === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine).first();
    const before = (await line.boundingBox())!.y;
    await search(page, "word");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Enter");
      await expect
        .poll(async () => {
          const box = (await page.locator(BOX).boundingBox())!;
          const match = (await page.locator(CURRENT).boundingBox())!;
          return match.y >= box.y + box.height || match.x + match.width <= box.x || match.x >= box.x + box.width;
        })
        .toBe(true);
    }
    const gutter = page.locator(".cm-lineNumbers .cm-gutterElement:visible", { hasText: /^1$/ });
    const level = async () => Math.abs((await gutter.boundingBox())!.y - (await line.boundingBox())!.y);
    if (mode === "source") await expect.poll(level).toBeLessThan(6);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await line.boundingBox())!.y).toBeCloseTo(before, 0);
    if (mode === "source") await expect.poll(level).toBeLessThan(6);
  });
}

test.describe("Persian", () => {
  const FA = "# کتاب\n\nکتاب‌ها و كتاب علي و علی.\n";

  test("matches both forms of a letter, and whole words around a half-space", async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg", locale: "fa" });
    await loadText(page, FA);
    await surface(page, "wysiwyg").click();
    await page.keyboard.press("ControlOrMeta+f");
    await page.keyboard.insertText("کتاب");
    await expect(count(page)).toHaveText(/^[۱-۳] از ۳$|^۳ مورد$/);
    await page.keyboard.press("Alt+w");
    await expect(count(page)).toHaveText(/۲/);
    await page.keyboard.press("Alt+c");
    await expect(count(page)).toHaveText(/۱ از ۱/);
  });

  test("opens from a Persian keyboard layout", async ({ page }) => {
    await start(page, FA, { mode: "source" });
    await page.evaluate(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ب",
          code: "KeyF",
          keyCode: 70,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect(find(page)).toBeFocused();
  });
});
