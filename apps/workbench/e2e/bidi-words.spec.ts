import { expect, test, type Page } from "@playwright/test";
import { SEL, getValue, loadText, openWorkbench } from "./utils";

/** Every non-space character of the first text block with its place on the screen, left to right within a row. */
async function onScreen(page: Page, selector: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate((block) => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const chars: { c: string; x: number; y: number }[] = [];
      for (let node; (node = walker.nextNode() as Text | null); )
        for (let i = 0; i < node.data.length; i++) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + 1);
          const box = r.getBoundingClientRect();
          if (box.width > 0) chars.push({ c: node.data[i]!, x: box.left + box.width / 2, y: box.top });
        }
      return chars
        .sort((a, b) => a.x - b.x)
        .map((c) => c.c)
        .join("");
    });
}

const SURFACES = [
  ["wysiwyg", "wysiwyg", `${SEL.wysiwyg} p`],
  ["source", "source", SEL.sourceLine],
  ["preview", "split", `${SEL.preview} p`],
] as const;

for (const [name, mode, selector] of SURFACES)
  test(`symbols stay on their side of a word of the other direction: ${name}`, async ({ page }) => {
    await openWorkbench(page, { mode });
    for (const [text, expected] of [
      ["سلام و درود \\<div", "<div"],
      ["سلام و درود div>", "div>"],
      ["سلام سلام *.divar.cloud", "*.divar.cloud"],
      ["زبان C++ خوب است", "C++"],
      ["زبان **C#** خوب است", "C#"],
      ["دستور npm install --save را", "npm install --save"],
      ["here is the #سلام tag", "مالس#"],
      // Brackets open on the right in Persian text, whatever they contain. Text is unmirrored here.
      ["سلام (React) خوب", ")React("],
      ["سلام (C++) خوب", ")C++("],
      ["سلام «React» خوب", "»React«"],
      ["بخوان React. خوب", ".React"],
      ["here is another (سلام) in English", "(مالس)"],
    ] as const) {
      await loadText(page, `${text}\n`);
      await expect.poll(() => onScreen(page, selector), { message: text }).toContain(expected);
      expect(await getValue(page)).toBe(`${text}\n`);
    }
  });

test("typing a symbol next to a word shows it, and the caret, on the right side", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, "سلام و درود\n");
  await page.evaluate(() => window.__raasta.editor.focus());
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" div>");
  await expect.poll(() => onScreen(page, `${SEL.wysiwyg} p`)).toContain("div>");
  const caret = await page.locator(".rst-bidi-caret").boundingBox();
  const symbol = await page.locator(".rst-attached-ltr").boundingBox();
  expect(Math.abs(caret!.x - (symbol!.x + symbol!.width))).toBeLessThanOrEqual(3);
});

/** Caret position after a paint. Pure positions have no overlay, so the DOM selection is measured. */
async function caretPoint(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const drawn = [...document.querySelectorAll(".rst-bidi-caret, .cm-cursor-primary")].find(
      (el) => el.getBoundingClientRect().height > 0,
    );
    // Between two rows there is a rectangle on each; the caret is drawn on the second.
    const r = [...(drawn ?? getSelection()!.getRangeAt(0)).getClientRects()].at(-1)!;
    return { x: r.left, y: r.top + r.height / 2 };
  });
}

const caretX = async (page: Page) => (await caretPoint(page)).x;

const WORDS = {
  code: "سلام دنیای React Native و `const x` با عدد ۱۲۳ پایان",
  link: "hello big سلام دنیا and `code` then [متن لینک](/a) end",
  symbols: "سلام C++ و *.divar.cloud (React) و --save خوب",
  edge: "React Native یک کتابخانه است abc",
};

for (const mode of ["wysiwyg", "source"] as const)
  for (const [name, text] of Object.entries(WORDS))
    test(`Ctrl+arrows always move the way they point: ${mode}, ${name}`, async ({ page }) => {
      await openWorkbench(page, { mode });
      await loadText(page, `${text}\n`);
      const block = page.locator(mode === "wysiwyg" ? `${SEL.wysiwyg} p` : SEL.sourceLine).first();
      const rtl = (await block.evaluate((el) => getComputedStyle(el).direction)) === "rtl";
      const word = process.platform === "darwin" ? "Alt" : "Control";
      for (const [from, key] of [
        ["Home", rtl ? "ArrowLeft" : "ArrowRight"],
        ["End", rtl ? "ArrowRight" : "ArrowLeft"],
      ] as const) {
        await page.evaluate(() => window.__raasta.editor.focus());
        await page.keyboard.press("ControlOrMeta+Home");
        await page.keyboard.press(from);
        const xs = [await caretX(page)];
        const box = (await block.boundingBox())!;
        const sign = key === "ArrowLeft" ? -1 : 1;
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press(`${word}+${key}`);
          xs.push(await caretX(page));
        }
        xs.forEach((x, i) => i && expect(sign * (x - xs[i - 1]!), `${key}: ${xs.map(Math.round)}`).toBeGreaterThan(-3));
        expect(sign * (xs.at(-1)! - xs[0]!), `${key}: ${xs.map(Math.round)}`).toBeGreaterThan(60);
        expect(xs.at(-1)!).toBeGreaterThan(box.x);
      }
    });

test("Ctrl+Shift+arrow extends word by word through mixed text", async ({ page }) => {
  await openWorkbench(page, { mode: "wysiwyg" });
  await loadText(page, "سلام دنیای React خوب\n");
  await page.evaluate(() => window.__raasta.editor.focus());
  await page.keyboard.press("ControlOrMeta+Home");
  const word = process.platform === "darwin" ? "Alt" : "Control";
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(`${word}+Shift+ArrowLeft`);
    seen.push(await page.evaluate(() => getSelection()!.toString()));
  }
  expect(seen).toEqual(["سلام", "سلام دنیای", "سلام دنیای React", "سلام دنیای React خوب"]);
});

for (const mode of ["wysiwyg", "source"] as const)
  test(`Ctrl+arrows follow the rows of a wrapped paragraph: ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, width: 260 });
    const text =
      "سلام و درود به شما این متن alpha beta gamma delta epsilon zeta eta theta iota kappa پایان متن فارسی با چندین واژه دیگر";
    await loadText(page, `${text}\n`);
    const word = process.platform === "darwin" ? "Alt" : "Control";
    for (const [from, key, sign] of [
      ["ControlOrMeta+Home", "ArrowLeft", 1],
      ["ControlOrMeta+End", "ArrowRight", -1],
    ] as const) {
      await page.evaluate(() => window.__raasta.editor.focus());
      await page.keyboard.press(from);
      if (from.endsWith("End")) await page.keyboard.press("ArrowRight");
      const seen = [await caretPoint(page)];
      for (let i = 0; i < 21; i++) {
        await page.keyboard.press(`${word}+${key}`);
        seen.push(await caretPoint(page));
      }
      const path = `${key}: ${seen.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" ")}`;
      const rows = new Set(seen.map((p) => Math.round(p.y / 12)));
      expect(rows.size, path).toBeGreaterThan(2);
      seen.forEach((p, i) => {
        if (!i) return;
        const down = sign * (p.y - seen[i - 1]!.y);
        expect(down, path).toBeGreaterThan(-8);
        // Within a row the caret keeps going the way the key points.
        if (down < 8) expect(sign * (seen[i - 1]!.x - p.x), path).toBeGreaterThan(-3);
      });
    }
  });

const WRAPPED = {
  rtl: "سلام و درود به شما این متن alpha beta gamma delta epsilon zeta eta theta iota kappa پایان متن فارسی با چندین واژه دیگر",
  ltr: "here is some plain English text and then سلام و درود به شما دوستان خوب و گرامی ما در این متن and this is the end of it, with a few more English words so that the paragraph keeps its direction",
  seams: "سلام دنیا React Native خوب است alpha و beta متن دیگر فارسی gamma پایان این بند `const value` متن",
};

for (const mode of ["wysiwyg", "source"] as const)
  for (const [name, text] of Object.entries(WRAPPED))
    for (const from of ["Home", "End"] as const)
      test(`plain arrows follow the rows of a wrapped paragraph: ${mode}, ${name}, from ${from}`, async ({ page }) => {
        await openWorkbench(page, { mode, width: 260 });
        await loadText(page, `${text}\n`);
        const key = (name === "ltr") === (from === "Home") ? "ArrowRight" : "ArrowLeft";
        const down = from === "Home" ? 1 : -1;
        await page.evaluate(() => window.__raasta.editor.focus());
        await page.keyboard.press(`ControlOrMeta+${from}`);
        if (from === "End") await page.keyboard.press(key);
        const seen = [await caretPoint(page)];
        for (let i = 0; i < text.length - 5; i++) {
          await page.keyboard.press(key);
          seen.push(await caretPoint(page));
        }
        const path = `${key}: ${seen.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" ")}`;
        expect(down * (seen.at(-1)!.y - seen[0]!.y), path).toBeGreaterThan(40);
        const right = key === "ArrowRight" ? 1 : -1;
        seen.forEach((p, i) => {
          if (!i) return;
          const rows = down * (p.y - seen[i - 1]!.y);
          expect(rows, `step ${i} ${path}`).toBeGreaterThan(-8);
          if (rows < 8) expect(right * (p.x - seen[i - 1]!.x), `step ${i} ${path}`).toBeGreaterThan(-3);
        });
      });

test("Shift+arrows select across a row end and back again in source mode", async ({ page }) => {
  await openWorkbench(page, { mode: "source", width: 260 });
  await loadText(page, "hello world again and more and more and more سلام end\n");
  await page.evaluate(() => window.__raasta.editor.focus());
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("End");
  const selected = () => page.evaluate(() => getSelection()!.toString());
  const sizes: number[] = [];
  for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowRight"]) {
    await page.keyboard.press(`Shift+${key}`);
    sizes.push((await selected()).length);
  }
  expect(sizes).toEqual([1, 2, 1, 0, 1, 0]);
});

for (const mode of ["wysiwyg", "source"] as const)
  test(`Ctrl+Shift+arrows select along the path of Ctrl+arrows in a wrapped paragraph: ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, width: 260 });
    await loadText(page, `${WRAPPED.rtl}\n`);
    const word = process.platform === "darwin" ? "Alt" : "Control";
    const walk = async (start: string, keys: string, steps: number) => {
      await page.evaluate(() => window.__raasta.editor.focus());
      await page.keyboard.press(`ControlOrMeta+${start}`);
      if (start === "End") await page.keyboard.press("ArrowRight");
      const heads: number[] = [];
      for (let i = 0; i < steps; i++) {
        await page.keyboard.press(keys);
        heads.push(
          await page.evaluate(() => {
            const { focusNode, focusOffset } = getSelection()!;
            const before = document.createRange();
            before.selectNodeContents(focusNode!.parentElement!.closest("p, .cm-line")!);
            before.setEnd(focusNode!, focusOffset);
            return before.toString().length;
          }),
        );
      }
      return heads;
    };
    const { rtl } = WRAPPED;
    const [runStart, runEnd] = [rtl.indexOf("alpha"), rtl.indexOf("kappa") + "kappa".length];
    for (const [start, key] of [
      ["Home", "ArrowLeft"],
      ["End", "ArrowRight"],
    ] as const) {
      const moved = await walk(start, `${word}+${key}`, 24);
      const selected = await walk(start, `${word}+Shift+${key}`, 24);
      const inside = moved.map((head) => head >= runStart && head < runEnd);
      expect(inside.filter(Boolean).length).toBeGreaterThan(5);
      // Leaving the English text, the same spot on the screen is the place that includes all of it.
      const leaving = inside.lastIndexOf(true);
      if (start === "Home") moved[leaving] = runEnd;
      // Going up, this only happens where Persian and English share a row.
      else if (selected[leaving] === runStart) moved[leaving] = runStart;
      expect(selected).toEqual(moved);
    }
  });

for (const mode of ["wysiwyg", "source"] as const)
  test(`Ctrl+arrows get past a word that is broken between two rows: ${mode}`, async ({ page }) => {
    await openWorkbench(page, { mode, width: 260 });
    await loadText(page, "سلام به شما دوستان گرامی، این یک متن فارسی ساده و روان است abcdefghijklmnopqrstuvwxyzabcdefghij خوب\n");
    const word = process.platform === "darwin" ? "Alt" : "Control";
    for (const keys of [word, `${word}+Shift`]) {
      await page.evaluate(() => window.__raasta.editor.focus());
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("ArrowRight");
      for (let i = 0; i < 24; i++) await page.keyboard.press(`${keys}+ArrowRight`);
      if (keys === word) await page.keyboard.press("Shift+ControlOrMeta+End");
      expect(await page.evaluate(() => getSelection()!.toString())).toContain("سلام به شما");
    }
  });
