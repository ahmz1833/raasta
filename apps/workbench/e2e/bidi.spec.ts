import { expect, test, type Page } from "@playwright/test";
import { SEL, caret, expectValue, focusEnd, loadText, modelText, openWorkbench, surface } from "./utils";

type Engine = "wysiwyg" | "source";
const ENGINES: Engine[] = ["wysiwyg", "source"];

/** RTL paragraph that starts and ends with Persian and embeds every LTR island kind the caret must cross. */
const MIXED = "آغاز متن `const x` و واژه React با عدد ۱۴۰۳ و 2024 (پرانتز) پایان";
const PURE_RTL = "این یک جمله فارسی ساده است";

/** Rendered text differs per engine: WYSIWYG hides the backticks. */
const rendered = (engine: Engine, md: string) => (engine === "wysiwyg" ? md.replace(/`/g, "") : md);

/**
 * Put the caret at the start of the (single-block) document with the keyboard. A mouse click
 * followed immediately by Home races ProseMirror's deferred mouseup selection sync in Chromium.
 */
async function caretToDocStart(page: Page, engine: Engine, text: string) {
  const block = page.locator(engine === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine, { hasText: text }).first();
  await expect(block).toBeVisible();
  await expect(async () => {
    await page.evaluate(() => window.__raasta.editor.focus());
    await page.keyboard.press("ControlOrMeta+Home");
    expect((await caret(page)).offset).toBe(0);
  }).toPass();
  return block;
}

/** Press `key` until the caret offset equals `target` (or `max` presses); returns visited offsets. */
async function walk(page: Page, key: string, target: number, max: number): Promise<number[]> {
  const seen: number[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const { offset } = await caret(page);
    seen.push(offset);
    if (offset === target) break;
  }
  return seen;
}

/** Indices in `seq` whose offset lies strictly inside [from, to] must be one contiguous run. */
function traversedOnce(seq: number[], from: number, to: number): boolean {
  const idx = seq.map((o, i) => (o > from && o < to ? i : -1)).filter((i) => i >= 0);
  return idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
}

/** Effective direction + whether the node is inside a bidi-isolating ltr element below its block. */
async function isolationOf(page: Page, rootSel: string, needle: string) {
  return page.evaluate(
    ({ rootSel, needle }) => {
      const root = document.querySelector(rootSel);
      if (!root) return null;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.includes(needle)) continue;
        let el = node.parentElement;
        const chain: string[] = [];
        while (el && el !== root && !el.matches("p, li, td, th, h1, h2, h3, h4, h5, h6, .cm-line")) {
          const cs = getComputedStyle(el);
          chain.push(`${el.tagName.toLowerCase()}:${cs.unicodeBidi}:${cs.direction}`);
          if (/isolate|plaintext/.test(cs.unicodeBidi) && cs.direction === "ltr") return { isolated: true, chain };
          el = el.parentElement;
        }
        return { isolated: false, chain };
      }
      return null;
    },
    { rootSel, needle },
  );
}

/** Active directional flag attribute on the current engine surface, or null when not on a seam. */
async function bidiFlag(page: Page, engine: Engine): Promise<string | null> {
  const sel = engine === "wysiwyg" ? ".rst-wysiwyg .ProseMirror" : ".rst-source .cm-editor";
  return page
    .locator(sel)
    .first()
    .evaluate((el) => (el as HTMLElement).dataset.bidiFlag ?? null);
}

/** Visual X coordinate of the rendered directional caret (Source `.cm-cursor-primary` or WYSIWYG `.rst-bidi-caret`). */
async function boundaryCaretX(page: Page, engine: Engine): Promise<number | null> {
  const sel = engine === "wysiwyg" ? ".rst-wysiwyg .rst-bidi-caret" : ".cm-cursor-primary";
  return page.evaluate(async (s) => {
    await new Promise(requestAnimationFrame);
    const el = document.querySelector(s) as HTMLElement | null;
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    return r.height > 0 ? r.left : null;
  }, sel);
}

for (const engine of ENGINES) {
  test.describe(`BiDi caret movement — ${engine}`, () => {
    test.beforeEach(async ({ page }) => {
      await openWorkbench(page, { mode: engine });
    });

    test("Home/End land on logical line start/end of an RTL line", async ({ page }) => {
      await loadText(page, `${MIXED}\n`);
      await caretToDocStart(page, engine, "آغاز");
      const text = rendered(engine, MIXED);
      await page.keyboard.press("End");
      expect(await caret(page)).toMatchObject({ offset: text.length, text });
      await page.keyboard.press("Home");
      expect((await caret(page)).offset).toBe(0);
      await page.keyboard.press("End");
      expect((await caret(page)).offset).toBe(text.length);
    });

    test("ArrowLeft in pure RTL text advances the logical offset by exactly one", async ({ page }) => {
      await loadText(page, `${PURE_RTL}\n`);
      await caretToDocStart(page, engine, "این");
      const seq = await walk(page, "ArrowLeft", PURE_RTL.length, PURE_RTL.length + 2);
      expect(seq).toEqual(Array.from({ length: PURE_RTL.length }, (_, i) => i + 1));
      const back = await walk(page, "ArrowRight", 0, PURE_RTL.length + 2);
      expect(back).toEqual(Array.from({ length: PURE_RTL.length }, (_, i) => PURE_RTL.length - i - 1));
    });

    test("arrows cross LTR islands (code, English, digits) predictably in both directions", async ({ page }) => {
      await loadText(page, `${MIXED}\n`);
      await caretToDocStart(page, engine, "آغاز");
      const text = rendered(engine, MIXED);
      const left = await walk(page, "ArrowLeft", text.length, text.length + 12);
      // Never stuck at the start and always reaches the logical end of an RTL line.
      expect(left.at(-1), `visited ${JSON.stringify(left)}`).toBe(text.length);
      expect(left.length).toBeLessThanOrEqual(text.length + 8);
      // Each LTR island is traversed in one go instead of the caret bouncing in and out.
      for (const word of [engine === "wysiwyg" ? "const x" : "`const x`", "React", "۱۴۰۳", "2024"]) {
        const from = text.indexOf(word);
        expect(traversedOnce(left, from, from + word.length), `island "${word}" in ${JSON.stringify(left)}`).toBe(true);
      }
      // Every logical position is reachable.
      const visited = new Set([0, ...left]);
      for (let i = 0; i <= text.length; i++)
        expect(visited.has(i), `offset ${i} never visited: ${JSON.stringify(left)}`).toBe(true);
      // ArrowRight walks back to the start with the same guarantees.
      const right = await walk(page, "ArrowRight", 0, text.length + 12);
      expect(right.at(-1), `visited ${JSON.stringify(right)}`).toBe(0);
      expect(right.length).toBeLessThanOrEqual(text.length + 8);
      const back = new Set([text.length, ...right]);
      for (let i = 0; i <= text.length; i++)
        expect(back.has(i), `offset ${i} never visited going right: ${JSON.stringify(right)}`).toBe(true);
      for (const word of [engine === "wysiwyg" ? "const x" : "`const x`", "React", "۱۴۰۳", "2024"]) {
        const from = text.indexOf(word);
        expect(traversedOnce(right, from, from + word.length), `island "${word}" in ${JSON.stringify(right)}`).toBe(
          true,
        );
      }
      // No dead key presses in either direction.
      for (const seq of [
        [0, ...left],
        [text.length, ...right],
      ])
        expect(
          seq.every((o, i) => i === 0 || o !== seq[i - 1]),
          JSON.stringify(seq),
        ).toBe(true);
    });

    test("stops twice with opposing directional flags at each RTL↔LTR seam of سلامsaلام", async ({ page }) => {
      await loadText(page, "سلامsaلام\n");
      await caretToDocStart(page, engine, "سلامsaلام");

      const snap = async () => ({
        offset: (await caret(page)).offset,
        flag: await bidiFlag(page, engine),
        x: await boundaryCaretX(page, engine),
      });

      const steps = [await snap()];
      for (let i = 0; i < 11; i++) {
        await page.keyboard.press("ArrowLeft");
        steps.push(await snap());
      }

      expect(steps.map((s) => [s.offset, s.flag])).toEqual([
        [0, null],
        [1, null],
        [2, null],
        [3, null],
        [4, "right"],
        [6, "left"],
        [5, null],
        [4, "right"],
        [6, "left"],
        [7, null],
        [8, null],
        [9, null],
      ]);

      // Seam 1 (a | م): stops 4 and 5 share the same visual X; Seam 2 (ل | s): stops 7 and 8 share a leftward visual X.
      const seam1Right = steps[4]!.x!;
      const seam1Left = steps[5]!.x!;
      const seam2Right = steps[7]!.x!;
      const seam2Left = steps[8]!.x!;
      expect(seam1Right).not.toBeNull();
      expect(Math.abs(seam1Right - seam1Left)).toBeLessThanOrEqual(2.5);
      expect(Math.abs(seam2Right - seam2Left)).toBeLessThanOrEqual(2.5);
      expect(seam2Right).toBeLessThan(seam1Right - 4);

      // Walking back right reverses every offset and flag identically.
      const reverse: Array<[number, string | null]> = [];
      for (let i = 0; i < 11; i++) {
        await page.keyboard.press("ArrowRight");
        const s = await snap();
        reverse.push([s.offset, s.flag]);
      }
      expect(reverse).toEqual(
        steps
          .slice(0, -1)
          .reverse()
          .map((s) => [s.offset, s.flag]),
      );
    });

    test("typing at each of the four seam stops inserts into the side the flag points to", async ({ page }) => {
      const cases: Array<{ presses: number; expectedFlag: "left" | "right"; insert: string; expectedText: string }> = [
        { presses: 4, expectedFlag: "right", insert: "ه", expectedText: "سلامهsaلام" },
        { presses: 5, expectedFlag: "left", insert: "x", expectedText: "سلامsaxلام" },
        { presses: 7, expectedFlag: "right", insert: "x", expectedText: "سلامxsaلام" },
        { presses: 8, expectedFlag: "left", insert: "ن", expectedText: "سلامsaنلام" },
      ];
      for (const c of cases) {
        await loadText(page, "سلامsaلام\n");
        await caretToDocStart(page, engine, "سلامsaلام");
        for (let i = 0; i < c.presses; i++) await page.keyboard.press("ArrowLeft");
        expect(await bidiFlag(page, engine)).toBe(c.expectedFlag);
        await page.keyboard.insertText(c.insert);
        const val = await expectValue(page, (v) => v.includes(c.expectedText));
        expect(val.trim()).toBe(c.expectedText);
      }
    });

    test("typing English inside Persian and Persian inside English shows the expected boundary flag", async ({
      page,
    }) => {
      // 1. RTL سلام: move to سل|ام (2 ArrowLefts), type s then a -> flag="left" (◀)
      await loadText(page, "سلام\n");
      await caretToDocStart(page, engine, "سلام");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      expect(await bidiFlag(page, engine)).toBeNull();
      await page.keyboard.type("s");
      await expectValue(page, (v) => v.trim() === "سلsام");
      expect(await bidiFlag(page, engine)).toBe("left");
      await page.keyboard.type("a");
      await expectValue(page, (v) => v.trim() === "سلsaام");
      expect(await bidiFlag(page, engine)).toBe("left");
      expect(await boundaryCaretX(page, engine)).not.toBeNull();

      // 2. LTR salam: move to sal|am (3 ArrowRights), type س then ل -> flag="right" (▶)
      await loadText(page, "salam\n");
      await caretToDocStart(page, engine, "salam");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      expect(await bidiFlag(page, engine)).toBeNull();
      await page.keyboard.insertText("س");
      await expectValue(page, (v) => v.trim() === "salسam");
      expect(await bidiFlag(page, engine)).toBe("right");
      await page.keyboard.insertText("ل");
      await expectValue(page, (v) => v.trim() === "salسلam");
      expect(await bidiFlag(page, engine)).toBe("right");
      expect(await boundaryCaretX(page, engine)).not.toBeNull();
    });

    test("typing parentheses in RTL keeps logical character order", async ({ page }) => {
      await focusEnd(page, engine);
      const typed = "سلام (دنیا) و [فهرست] پایان";
      await page.keyboard.type(typed);
      const v = await expectValue(page, (x) => x.includes("پایان"));
      // Compare the parsed text so harmless escapes (e.g. `\[`) don't matter, only character order.
      expect(await modelText(page, v)).toBe(typed);
      // Closing brackets typed over auto-paired ones must not duplicate.
      expect(v.match(/\)/g)?.length).toBe(1);
      expect(v.match(/]/g)?.length).toBe(1);
    });

    test("typing English and digits inside an RTL line keeps model order", async ({ page }) => {
      await focusEnd(page, engine);
      const typed = "نسخه React 19 در سال ۱۴۰۳ منتشر شد.";
      await page.keyboard.type(typed);
      const v = await expectValue(page, (x) => x.includes("منتشر"));
      expect(await modelText(page, v)).toBe(typed);
    });
  });
}

test.describe("BiDi rendering — wysiwyg", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { mode: "wysiwyg" });
    await loadText(
      page,
      [
        "پاراگراف فارسی با `inline code` و $x^2+1$ و https://example.com/path پایان.",
        "",
        "English paragraph with a فارسی word.",
        "",
        "123 شروع با عدد ولی فارسی.",
        "",
        "# عنوان فارسی",
        "",
        "## Heading in English",
        "",
        "- مورد فهرست",
        "- English item",
        "",
      ].join("\n"),
    );
  });

  test("blocks get their direction from their own prose", async ({ page }) => {
    const dirs = await page.evaluate((sel) => {
      const root = document.querySelector(sel)!;
      return [...root.querySelectorAll("p, h1, h2, li")].map((el) => [
        el.textContent?.trim().slice(0, 12),
        getComputedStyle(el).direction,
      ]);
    }, SEL.wysiwyg);
    const byStart = Object.fromEntries(dirs);
    expect(byStart["پاراگراف فار"]).toBe("rtl");
    expect(byStart["English para"]).toBe("ltr");
    expect(byStart["123 شروع با "]).toBe("rtl");
    expect(byStart["عنوان فارسی"]).toBe("rtl");
    expect(byStart["Heading in E"]).toBe("ltr");
    expect(byStart["مورد فهرست"]).toBe("rtl");
    expect(byStart["English item"]).toBe("ltr");
  });

  test("inline code, inline math and URLs are LTR isolates", async ({ page }) => {
    const code = await isolationOf(page, SEL.wysiwyg, "inline code");
    expect(code?.isolated, JSON.stringify(code)).toBe(true);
    const url = await isolationOf(page, SEL.wysiwyg, "example.com");
    expect(url?.isolated, JSON.stringify(url)).toBe(true);
    const math = page.locator(`${SEL.wysiwyg} .rst-math-inline`).first();
    await expect(math).toBeVisible();
    const style = await math.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { ub: cs.unicodeBidi, dir: cs.direction };
    });
    expect(style.ub).toMatch(/isolate/);
    expect(style.dir).toBe("ltr");
  });

  test("the English layout stays LTR when the first block is Persian", async ({ page }) => {
    await expect(page.locator(SEL.root)).toHaveAttribute("lang", "en");
    await expect(page.locator(SEL.root)).toHaveAttribute("dir", "ltr");
    await expect(page.locator(SEL.root)).toHaveAttribute("data-dir", "ltr");
    await expect(page.locator(SEL.wysiwyg + " p").first()).toHaveCSS("direction", "rtl");
  });

  test("seam stops and multi-keystroke typing preserve inline code, links, and styled marks", async ({ page }) => {
    const cases: Array<{ md: string; presses: number; flag: "left" | "right"; keys: string; expected: string }> = [
      { md: "سلام `sa` لام", presses: 5, flag: "right", keys: "ه", expected: "سلام ه`sa` لام" },
      { md: "سلام `sa` لام", presses: 6, flag: "left", keys: "xy", expected: "سلام `saxy` لام" },
      { md: "سلام `sa` لام", presses: 8, flag: "right", keys: "xy", expected: "سلام `xysa` لام" },
      {
        md: "سلام [sa](https://x.com) لام",
        presses: 6,
        flag: "left",
        keys: "xy",
        expected: "سلام [saxy](https://x.com) لام",
      },
      {
        md: "سلام [sa](https://x.com) لام",
        presses: 8,
        flag: "right",
        keys: "xy",
        expected: "سلام [xysa](https://x.com) لام",
      },
      { md: "سلام **sa** لام", presses: 6, flag: "left", keys: "xy", expected: "سلام **saxy** لام" },
      { md: "سلام ~~sa~~ لام", presses: 8, flag: "right", keys: "xy", expected: "سلام ~~xysa~~ لام" },
      {
        md: "سلام [`sa`](https://x.com) لام",
        presses: 6,
        flag: "left",
        keys: "xy",
        expected: "سلام [`saxy`](https://x.com) لام",
      },
    ];
    for (const c of cases) {
      await loadText(page, `${c.md}\n`);
      await caretToDocStart(page, "wysiwyg", "سلام");
      for (let i = 0; i < c.presses; i++) await page.keyboard.press("ArrowLeft");
      expect(await bidiFlag(page, "wysiwyg"), c.md).toBe(c.flag);
      if (/^[a-z]+$/i.test(c.keys)) await page.keyboard.type(c.keys);
      else await page.keyboard.insertText(c.keys);
      const val = await expectValue(page, (v) => v.includes(c.expected));
      expect(val.trim()).toBe(c.expected);
    }

    // Inline-code-only Persian block steps cleanly and shows the left flag when typing English inside.
    await loadText(page, "`سلام`\n");
    await caretToDocStart(page, "wysiwyg", "سلام");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.type("sa");
    const val = await expectValue(page, (v) => v.trim() === "`سلsaام`");
    expect(val.trim()).toBe("`سلsaام`");
    expect(await bidiFlag(page, "wysiwyg")).toBe("left");
  });

  test("directional caret stays aligned under RTL left scrollbar/scroll and stays put on backspace/click at code edges", async ({
    page,
  }) => {
    const filler = Array.from({ length: 12 }, (_, i) => `پاراگراف شماره ${i + 1} برای ایجاد اسکرول عمودی.`).join(
      "\n\n",
    );
    const target = "عبارت انگلیسی مثل `createEditor()`، و ادامه متن فارسی.";
    await loadText(page, `${filler}\n\n${target}\n\n${filler}\n`);

    // Force a 15px left border/scrollbar offset (`clientLeft = 15`) and non-zero vertical scroll on `.rst-wysiwyg`.
    await page.evaluate(() => {
      const host = document.querySelector(".rst-wysiwyg") as HTMLElement;
      host.dir = "rtl";
      host.style.height = "260px";
      host.style.overflowY = "scroll";
      host.style.borderLeft = "15px solid transparent";
    });
    const code = page.locator(`${SEL.wysiwyg} code`, { hasText: "createEditor()" }).first();
    await code.scrollIntoViewIfNeeded();
    const box = (await code.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    const readOverlay = () =>
      page.evaluate(() => {
        const pm = document.querySelector(".rst-wysiwyg .ProseMirror") as HTMLElement;
        const host = pm.parentElement!;
        const ov = host.querySelector(".rst-bidi-caret") as HTMLElement;
        const codeEl = pm.querySelector("code")!;
        const cr = codeEl.getBoundingClientRect();
        const or = ov.getBoundingClientRect();
        return {
          flag: pm.dataset.bidiFlag ?? null,
          hidden: ov.hidden,
          codeL: cr.left,
          codeR: cr.right,
          codeTop: cr.top,
          ovX: ov.hidden ? null : or.left,
          ovTop: ov.hidden ? null : or.top,
          clientLeft: host.clientLeft,
          scrollTop: host.scrollTop,
        };
      });

    // Step right to the `)` seam and verify overlay aligns with codeR & codeTop despite clientLeft=15 + scrollTop>0.
    for (let i = 0; i < 16; i++) {
      const s = await readOverlay();
      if (s.flag) break;
      await page.keyboard.press("ArrowRight");
    }
    const rightSeam = await readOverlay();
    expect(rightSeam.clientLeft).toBeGreaterThanOrEqual(15);
    expect(rightSeam.scrollTop).toBeGreaterThan(0);
    expect(rightSeam.ovX).not.toBeNull();
    expect(Math.abs(rightSeam.ovX! - rightSeam.codeR)).toBeLessThan(12);
    expect(Math.abs(rightSeam.ovTop! - rightSeam.codeTop)).toBeLessThan(10);

    // Walk left across `createEditor()` to `|createEditor()` and verify typing + Backspace stays at the LEFT edge.
    for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowLeft");
    const leftSeam = await readOverlay();
    expect(leftSeam.flag).toBe("right");
    expect(Math.abs(leftSeam.ovX! - leftSeam.codeL)).toBeLessThan(12);

    await page.keyboard.type("x");
    await page.keyboard.press("Backspace");
    const afterBack = await readOverlay();
    expect(afterBack.flag).toBe("right");
    expect(Math.abs(afterBack.ovX! - afterBack.codeL)).toBeLessThan(12);

    // Click right edge of `createEditor()` (spaced apart from earlier click) and verify it lands on the RIGHT edge.
    const box2 = (await code.boundingBox())!;
    await page.waitForTimeout(450);
    await page.mouse.click(box2.x + box2.width - 2, box2.y + box2.height / 2);
    await expect
      .poll(async () => {
        const s = await readOverlay();
        return s.ovX != null && Math.abs(s.ovX - s.codeR) < 12;
      })
      .toBe(true);
  });
});

test.describe("BiDi rendering — source", () => {
  test("inline code and URLs are isolated inside RTL lines", async ({ page }) => {
    await openWorkbench(page, { mode: "source" });
    await loadText(page, "پاراگراف فارسی با `inline code` و https://example.com/path پایان.\n");
    await expect(page.locator(SEL.sourceLine).first()).toBeVisible();
    const code = await isolationOf(page, SEL.source, "inline code");
    expect(code?.isolated, JSON.stringify(code)).toBe(true);
    const url = await isolationOf(page, SEL.source, "example.com");
    expect(url?.isolated, JSON.stringify(url)).toBe(true);
  });
});

test("caret position survives a wysiwyg → source → wysiwyg round trip approximately", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  const lines = Array.from({ length: 40 }, (_, i) => `پاراگراف شماره ${i + 1} با متن فارسی.`);
  await loadText(page, `${lines.join("\n\n")}\n`);
  await page.locator(`${SEL.wysiwyg} p`, { hasText: "شماره 30 " }).click();
  await page.evaluate(() => window.__raasta.editor.setMode("source"));
  await expect(surface(page, "source")).toBeVisible();
  const line = await page.evaluate(() => window.__raasta.editor.getSelectionInfo().line);
  // Paragraph 30 sits on source line 59; allow block-granularity slack.
  expect(Math.abs(line - 59)).toBeLessThanOrEqual(2);
});

test("arrows cross inline JSX shortcuts in visual order in RTL source", async ({ page }) => {
  const keys = "<Kbd>Shift</Kbd> + <Kbd>Space</Kbd>";
  const prefix = "در اینجا با کلید ";
  const text = prefix + keys + " ادامه دهید";
  await openWorkbench(page, { mode: "source", width: 1200 });
  await loadText(page, text);
  const run = page.locator(`${SEL.sourceLine}[dir=rtl] .rst-isolate`);
  await expect(run).toHaveText(keys);
  const box = (await run.boundingBox())!;
  const step = box.width / keys.length;
  await page.mouse.click(box.x + step * 2, box.y + box.height / 2);
  const cursor = page.locator(".cm-cursor-primary").first();
  const position = () =>
    cursor.evaluate(async (el) => {
      await new Promise(requestAnimationFrame);
      return el.getBoundingClientRect().x;
    });
  let x = await position();
  let offset = (await caret(page)).offset;
  expect(offset).toBe(prefix.length + 2);
  for (const dir of [1, -1]) {
    for (let i = 0; i < keys.length - 4; i++) {
      await page.keyboard.press(dir === 1 ? "ArrowRight" : "ArrowLeft");
      const next = await position();
      offset += dir;
      expect((await caret(page)).offset).toBe(offset);
      expect((next - x) * dir).toBeGreaterThan(0);
      expect(Math.abs(next - x)).toBeLessThan(step * 1.8);
      x = next;
    }
  }
  await expectValue(page, (value) => value === text);
});

/** Selection as `[block index, offset]` pairs plus the caret's rendered X and flag attributes. */
async function state(page: Page, engine: Engine) {
  return page.evaluate(async (engine) => {
    // Source draws its caret in a measure phase; WYSIWYG updates its overlay synchronously.
    if (engine === "source") await new Promise((r) => requestAnimationFrame(r));
    const root = document.querySelector<HTMLElement>(
      engine === "wysiwyg" ? ".rst-wysiwyg .ProseMirror" : ".rst-source .cm-editor",
    )!;
    const blocks = [...root.querySelectorAll(".cm-line, p")];
    const locate = (node: Node, offset: number): [number, number] => {
      const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement!;
      const block = el.closest(".cm-line, p")!;
      const r = document.createRange();
      r.setStart(block, 0);
      r.setEnd(node, offset);
      return [blocks.indexOf(block), r.toString().length];
    };
    const sel = getSelection()!;
    const head = locate(sel.focusNode!, sel.focusOffset);
    const content = document.createRange();
    content.selectNodeContents(blocks[head[0]]!);
    const box = content.getBoundingClientRect();
    const el = [
      ...document.querySelectorAll<HTMLElement>(
        engine === "wysiwyg" ? ".rst-wysiwyg .rst-bidi-caret" : ".cm-cursor-primary",
      ),
    ].find((c) => c.getBoundingClientRect().height > 0);
    const flag = root.dataset.bidiFlag;
    return {
      anchor: locate(sel.anchorNode!, sel.anchorOffset),
      head,
      selected: sel.toString(),
      flag: flag ? `${flag}:${root.dataset.bidiDir}` : null,
      x: el ? el.getBoundingClientRect().left : null,
      y: el ? el.getBoundingClientRect().top : null,
      top: box.top,
      left: box.left,
      right: box.right,
      arrow: el ? getComputedStyle(el, "::after").clipPath : null,
    };
  }, engine);
}

/** Hold `key` down: the browser marks every event after the first as auto-repeat. */
async function hold(page: Page, engine: Engine, key: string, times: number, modifier?: string) {
  const seen: string[] = [];
  if (modifier) await page.keyboard.down(modifier);
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    const s = await state(page, engine);
    seen.push(`${s.head[0]}:${s.head[1]}${s.flag ?? ""}`);
  }
  await page.keyboard.up(key);
  if (modifier) await page.keyboard.up(modifier);
  return seen;
}

/** Drop the trailing repeats of the resting position; anything visited twice before that is a loop. */
function settle(seen: string[]): string[] {
  let end = seen.length;
  while (end > 1 && seen[end - 1] === seen[end - 2]) end--;
  return seen.slice(0, end);
}

for (const engine of ENGINES) {
  test.describe(`BiDi paragraph edges — ${engine}`, () => {
    test.beforeEach(async ({ page }) => {
      await openWorkbench(page, { mode: engine });
    });

    for (const [name, text, dir] of [
      ["RTL starting with LTR", "React یک کتابخانه", "rtl"],
      ["RTL ending with LTR", "سلام دنیا abc", "rtl"],
      ["LTR starting with RTL", "سلام hello big world", "ltr"],
      ["LTR ending with RTL", "hello big world سلام", "ltr"],
    ] as const) {
      test(`Home, End and arrows — ${name}`, async ({ page }) => {
        await loadText(page, `${text}\n`);
        await caretToDocStart(page, engine, text);
        for (const [key, offset] of [
          ["End", text.length],
          ["End", text.length],
          ["Home", 0],
          ["Home", 0],
        ] as const) {
          await page.keyboard.press(key);
          const s = await state(page, engine);
          expect(s.head[1], key).toBe(offset);
          const { x } = s;
          const side = (key === "Home") === (dir === "ltr") ? s.left : s.right;
          if (x !== null) expect(Math.abs(x - side), `${key} x`).toBeLessThanOrEqual(2.5);
          if (s.flag) expect(s.flag).toBe(`${(key === "Home") === (dir === "ltr") ? "left" : "right"}:${dir}`);
        }

        const [ahead, back] = dir === "rtl" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
        const start = await state(page, engine);
        const out = await hold(page, engine, ahead, text.length + 4);
        const line = out.filter((s) => s.startsWith("0:"));
        // One seam and one paragraph edge add exactly two stops to the text's offsets.
        expect(new Set(line).size, out.join(" ")).toBe(text.length + 2);
        expect(out[text.length + 1], out.join(" ")).toMatch(new RegExp(`^0:${text.length}(?!\\d)`));

        await page.keyboard.press("End");
        const home = await hold(page, engine, back, text.length + 8);
        expect(new Set(settle(home)).size, home.join(" ")).toBe(settle(home).length);
        expect(home.at(-1)).toBe(`0:0${start.flag ?? ""}`);
      });
    }

    for (const [startKey, key] of [
      ["ControlOrMeta+Home", "ArrowLeft"],
      ["ControlOrMeta+Home", "ArrowRight"],
      ["ControlOrMeta+End", "ArrowLeft"],
      ["ControlOrMeta+End", "ArrowRight"],
    ] as const)
      test(`a held ${key} from ${startKey} never loops through mixed directions`, async ({ page }) => {
        const blocks = [
          "متن فارسی",
          "React و متن",
          "متن abc",
          "English one",
          "English سلام",
          "سلام دنیا",
          "خوب ok",
          "end",
        ];
        await loadText(page, `${blocks.join("\n\n")}\n`);
        for (const modifier of [undefined, "Shift"]) {
          await page.evaluate(() => window.__raasta.editor.focus());
          await page.keyboard.press(startKey);
          const seen = settle(await hold(page, engine, key, 75, modifier));
          const counts = new Map<string, number>();
          for (const s of seen) counts.set(s, (counts.get(s) ?? 0) + 1);
          // Ranges carry no flag, so an offset may appear at both of its seams but no more.
          expect(Math.max(...counts.values()), `${modifier ?? ""}+${key}: ${seen.join(" ")}`).toBeLessThanOrEqual(
            modifier === "Shift" ? 2 : 1,
          );
        }
      });

    test("selects s|aسلsaس|ل in both directions and replaces exactly that text", async ({ page }) => {
      const text = "saسلsaسل";
      const selected = "aسلsaس";
      const visit = async (from: number, keys: string[]) => {
        await caretToDocStart(page, engine, text);
        await page.keyboard.press(from === 1 ? "Home" : "End");
        const dir = await page
          .locator(engine === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine)
          .first()
          .evaluate((el) => getComputedStyle(el).direction);
        const [ahead, back] = dir === "rtl" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
        for (let i = 0; i < 12 && (await state(page, engine)).head[1] !== from; i++)
          await page.keyboard.press(from === 1 ? ahead : back);
        const heads: number[] = [];
        for (const k of keys) {
          await page.keyboard.press(`Shift+${k === "ahead" ? ahead : back}`);
          heads.push((await state(page, engine)).head[1]);
        }
        return { dir, heads };
      };

      await loadText(page, `${text}\n`);
      const fwd = await visit(1, Array(9).fill("ahead"));
      const reached = fwd.heads.lastIndexOf(7);
      expect(reached, `${fwd.dir}: ${fwd.heads}`).toBeGreaterThanOrEqual(0);
      const steps = reached + 1;

      await visit(1, Array(steps).fill("ahead"));
      expect(await state(page, engine)).toMatchObject({ anchor: [0, 1], head: [0, 7], selected });
      // The head retraces the same stops, so growing and shrinking are symmetric.
      const retrace = await visit(1, [...Array(steps).fill("ahead"), ...Array(steps - 1).fill("back")]);
      expect(retrace.heads.slice(steps)).toEqual(retrace.heads.slice(0, steps - 1).reverse());

      const rev = await visit(7, Array(9).fill("back"));
      const revSteps = rev.heads.lastIndexOf(1) + 1;
      expect(revSteps, `${rev.heads}`).toBeGreaterThan(0);
      await visit(7, Array(revSteps).fill("back"));
      expect(await state(page, engine)).toMatchObject({ anchor: [0, 7], head: [0, 1], selected });

      await page.keyboard.insertText("X");
      expect((await expectValue(page, (v) => v.includes("X"))).trim()).toBe("sXل");
    });

    test("every stop of saسلsaسل inserts at its own offset and moves the arrow the right way", async ({ page }) => {
      const text = "saسلsaسل";
      await loadText(page, `${text}\n`);
      await caretToDocStart(page, engine, text);
      await page.keyboard.press("Home");
      const dir = await page
        .locator(engine === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine)
        .first()
        .evaluate((el) => getComputedStyle(el).direction);
      const ahead = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
      const stops = [await state(page, engine)];
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press(ahead);
        stops.push(await state(page, engine));
      }
      const label = stops.map((s) => `${s.head[1]}${s.flag ?? ""}`).join(" ");
      // Four runs: 9 offsets, 3 doubled by seams, 1 by the paragraph edge.
      expect(new Set(stops.map((s) => `${s.head[1]}${s.flag}`)).size, label).toBe(13);
      for (const s of stops) {
        if (!s.flag) continue;
        // First polygon vertex is the arrow head: right side for LTR growth, left side for RTL.
        expect(s.arrow, s.flag).toMatch(s.flag.endsWith("ltr") ? /^polygon\(100% 50%/ : /^polygon\(0(px|%)? 50%/);
      }
      for (let i = 0; i < stops.length; i++) {
        await loadText(page, `${text}\n`);
        await caretToDocStart(page, engine, text);
        await page.keyboard.press("Home");
        for (let k = 0; k < i; k++) await page.keyboard.press(ahead);
        await page.keyboard.insertText("ن");
        const at = stops[i]!.head[1];
        const want = `${text.slice(0, at)}ن${text.slice(at)}`;
        expect((await expectValue(page, (v) => v.includes("ن"))).trim(), `stop ${i} of ${label}`).toBe(want);
      }
    });

    test("Home/End stay on the caret's row when the embedded run wraps", async ({ page }) => {
      const text = `${"English words that wrap ".repeat(8)}${"متن فارسی برای سطر بعد ".repeat(20)}the end`;
      await page.setViewportSize({ width: 700, height: 600 });
      await loadText(page, `${text}\n`);
      await caretToDocStart(page, engine, "English");
      await page.keyboard.press("End");
      const rowEnd = (await state(page, engine)).head[1];
      expect(rowEnd).toBeGreaterThan(20);
      expect(rowEnd).toBeLessThan(180);
      await page.keyboard.press("Home");
      expect((await state(page, engine)).head[1]).toBe(0);
    });

    for (const modifier of ["Control", "Control+Shift"])
      test(`held ${modifier}+arrows cross mixed-direction lines without looping`, async ({ page }) => {
        const blocks = [
          "متن فارسی",
          "React و متن",
          "متن abc",
          "English one",
          "English سلام",
          "سلام دنیا",
          "خوب ok",
          "end",
        ];
        await loadText(page, `${blocks.join("\n\n")}\n`);
        for (const startKey of ["ControlOrMeta+Home", "ControlOrMeta+End"])
          for (const key of ["ArrowLeft", "ArrowRight"]) {
            await page.evaluate(() => window.__raasta.editor.focus());
            await page.keyboard.press(startKey);
            const parts = modifier.split("+");
            for (const m of parts) await page.keyboard.down(m);
            const held = await hold(page, engine, key, 30);
            // Both sides of a word that starts a line can be offset 0; the flag tells them apart.
            const seen = settle(modifier === "Control" ? held : held.map((s) => s.replace(/[a-z].*/, "")));
            for (const m of parts) await page.keyboard.up(m);
            expect(new Set(seen).size, `${startKey} ${key}: ${seen.join(" ")}`).toBe(seen.length);
          }
      });

    test("clicking the margin beyond an embedded run goes to the paragraph edge", async ({ page }) => {
      for (const [text, side] of [
        ["سلام دنیا abc", "left"],
        ["hello big world سلام", "right"],
      ] as const) {
        await loadText(page, `${text}\n`);
        const block = await caretToDocStart(page, engine, text);
        const s = await state(page, engine);
        const box = (await block.boundingBox())!;
        await page.mouse.click(side === "left" ? s.left - 60 : s.right + 60, box.y + box.height / 2);
        await expect
          .poll(async () => {
            const c = await state(page, engine);
            return `${c.head[1]} ${c.flag}`;
          })
          .toBe(`${text.length} ${side}:${side === "left" ? "rtl" : "ltr"}`);
      }
    });

    test("the paragraph-edge caret stays on its own row when the embedded run wraps", async ({ page }) => {
      const text = `${"English words that wrap ".repeat(8)}${"متن فارسی برای سطر بعد ".repeat(20)}`.trim();
      await page.setViewportSize({ width: 700, height: 600 });
      await loadText(page, `${text}\n`);
      await caretToDocStart(page, engine, "English");
      await page.keyboard.press("Home");
      const s = await state(page, engine);
      expect(s).toMatchObject({ head: [0, 0], flag: "right:rtl" });
      expect(Math.abs(s.y! - s.top)).toBeLessThan(10);
      expect(Math.abs(s.x! - s.right)).toBeLessThanOrEqual(14);
    });

    test("Cmd+arrows on macOS go to the visual sides of the line", async ({ page }) => {
      await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
      await openWorkbench(page, { mode: engine });
      const text = "React و متن فارسی ساده abc";
      await loadText(page, `${text}\n`);
      await page.evaluate(() => window.__raasta.editor.focus());
      await page.keyboard.press("Meta+ArrowLeft");
      expect(await state(page, engine)).toMatchObject({ head: [0, text.length], flag: "left:rtl" });
      await page.keyboard.press("Meta+Shift+ArrowRight");
      expect(await state(page, engine)).toMatchObject({ anchor: [0, text.length], head: [0, 0] });
    });
  });
}
