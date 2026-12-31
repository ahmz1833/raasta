import { expect, test } from "@playwright/test";
import { SEL, expectValue, focusEnd, getValue, loadText, openWorkbench, paste, setMode } from "./utils";

/** Arabic Yeh / Kaf (U+064A / U+0643) vs Persian (U+06CC / U+06A9). */
const AR_YEH = "ي";
const AR_KAF = "ك";
const ar = (s: string) => s.replace(/ی/g, AR_YEH).replace(/ک/g, AR_KAF);

const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta name=Generator content="Microsoft Word 15"><style><!-- p.MsoNormal {mso-style-parent:""; margin:0cm;} --></style>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Normal</w:View></w:WordDocument></xml><![endif]--></head>
<body lang=FA style='tab-interval:36.0pt'>
<!--StartFragment-->
<p class=MsoNormal dir=RTL style='text-align:right;direction:rtl;unicode-bidi:embed'><b><span lang=FA style='font-family:"B Nazanin";mso-ascii-font-family:Calibri;mso-bidi-language:FA'>${ar("سلام")}</span></b><span lang=FA style='font-family:"B Nazanin"'> ${ar("دنیای کتاب")}<o:p></o:p></span></p>
<p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]><span lang=FA>${ar("مورد یک")}</span></p>
<!--EndFragment-->
</body></html>`;

test.describe("paste normalization — WYSIWYG", () => {
  test.beforeEach(async ({ page }) => {
    await openWorkbench(page, { locale: "fa", mode: "wysiwyg", preset: "cms" });
    await focusEnd(page, "wysiwyg");
  });

  test("plain text: Arabic ي/ك become Persian ی/ک", async ({ page }) => {
    await paste(page, { text: ar("یک کتاب کوچک") });
    const v = await expectValue(page, (x) => x.trim().length > 0);
    expect(v.trim()).toBe("یک کتاب کوچک");
  });

  test("HTML: prose normalized, inline code / code block / URL untouched", async ({ page }) => {
    const html = `<p>${ar("کتاب یک")} <code>${ar("کد_یک")}</code> <a href="https://example.com/${ar("کتاب")}">${ar("پیوند یک")}</a></p><pre><code>${ar("یک کد")}\n</code></pre>`;
    await paste(page, { html, text: "fallback" });
    const v = await expectValue(page, (x) => x.includes("example.com"));
    expect(v).toContain("کتاب یک");
    expect(v).toContain(`\`${ar("کد_یک")}\``);
    expect(v).toContain(`https://example.com/${ar("کتاب")}`);
    expect(v).toContain("[پیوند یک]");
    expect(v).toContain(ar("یک کد"));
  });

  test("normalization can be turned off", async ({ page }) => {
    await page.evaluate(() => window.__raasta.editor.updateOptions({ features: { normalizePersianOnPaste: false } }));
    // Re-focus: focus retention across updateOptions is asserted separately in layout.spec.
    await focusEnd(page, "wysiwyg");
    await paste(page, { text: ar("یک کتاب") });
    const v = await expectValue(page, (x) => x.trim().length > 0);
    expect(v.trim()).toBe(ar("یک کتاب"));
  });

  test("Word HTML is cleaned of mso junk", async ({ page }) => {
    await paste(page, { html: WORD_HTML, text: ar("سلام دنیای کتاب") });
    const v = await expectValue(page, (x) => x.includes("سلام"));
    expect(v).toContain("دنیای کتاب");
    expect(v).not.toMatch(/mso|MsoNormal|o:p|font-family|B Nazanin|<span|<\/?o:|supportLists|StartFragment|\[if/i);
    expect(v).not.toContain(AR_YEH);
    // Inside the editor DOM too: no Word styles leaked into the document.
    const leaked = await page.locator(`${SEL.wysiwyg} [style*="mso"], ${SEL.wysiwyg} [class^="Mso"]`).count();
    expect(leaked).toBe(0);
  });

  test("Telegram-style HTML with spans and br keeps text and line breaks sane", async ({ page }) => {
    const html = `<meta charset='utf-8'><span style="color: rgb(0,0,0); font-family: Roboto;">${ar("خط یک")}</span><br><span style="color: rgb(0,0,0);">${ar("خط دو")}</span>`;
    await paste(page, { html, text: `${ar("خط یک")}\n${ar("خط دو")}` });
    const v = await expectValue(page, (x) => x.includes("خط دو"));
    expect(v).toContain("خط یک");
    expect(v).not.toMatch(/color|Roboto|<span|<meta/i);
  });
});

test.describe("paste normalization — source", () => {
  test("prose normalized; code, inline code, URLs and JSX props untouched", async ({ page }) => {
    await openWorkbench(page, { locale: "fa", mode: "source", preset: "cms" });
    await focusEnd(page, "source");
    const md = [
      ar("متن یک کتاب با `کد_یک` و [پیوند](https://example.com/کتاب)"),
      "",
      ar('<Alert type="info" title="عنوان یک">'),
      "",
      ar("محتوای کامپوننت"),
      "",
      "</Alert>",
      "",
      "```js",
      ar('const s = "یک";'),
      "```",
      "",
    ].join("\n");
    await paste(page, { text: md });
    const v = await expectValue(page, (x) => x.includes("```js"));
    expect(v).toContain("متن یک کتاب با");
    expect(v).toContain(`\`${ar("کد_یک")}\``);
    expect(v).toContain(`(https://example.com/${ar("کتاب")})`);
    expect(v).toContain(`title="${ar("عنوان یک")}"`);
    expect(v).toContain("محتوای کامپوننت");
    expect(v).toContain(ar('const s = "یک";'));
  });

  test("Latin/Persian digits are kept by default", async ({ page }) => {
    await openWorkbench(page, { locale: "fa", mode: "source" });
    await focusEnd(page, "source");
    await paste(page, { text: "سال 2024 و ۱۴۰۳ و ٢٠٢٤" });
    expect((await expectValue(page, (x) => x.includes("سال"))).trim()).toBe("سال 2024 و ۱۴۰۳ و ٢٠٢٤");
  });
});

for (const mode of ["source", "wysiwyg"] as const) {
  test(`${mode} paste keeps reference links pointing to their definition`, async ({ page }) => {
    await openWorkbench(page, { mode, params: { "f.normalizePersianOnPaste": "1" } });
    const key = ar("علیکم");
    const url = "https://example.org/";
    const definition = `[${key}]: ${url}`;
    const links = `[${key}] and [${key}][] and [Hello][${key}]`;
    if (mode === "source") await loadText(page, definition + "\n\n");
    await focusEnd(page, mode);
    await paste(page, { text: mode === "source" ? links : `${links}\n\n${definition}` });
    await expectValue(page, (value) => value.includes("Hello"));
    await setMode(page, "split");
    const anchors = page.locator(`${SEL.preview} a`);
    await expect(anchors).toHaveText([key, key, "Hello"]);
    for (const anchor of await anchors.all()) await expect(anchor).toHaveAttribute("href", url);
  });
}

test("paste into a code island is never normalized", async ({ page }) => {
  await openWorkbench(page, { locale: "fa", mode: "wysiwyg" });
  await page.evaluate(() => window.__raasta.loadSource("```\nplaceholder\n```\n"));
  const island = page.locator(`${SEL.wysiwyg} ${SEL.island("code")} .cm-content`);
  await island.click();
  await page.keyboard.press("ControlOrMeta+a");
  await paste(page, { text: ar("یک کد") });
  await expectValue(page, (v) => v.includes(ar("یک کد")));
  expect(await getValue(page)).not.toContain("یک کد");
});
