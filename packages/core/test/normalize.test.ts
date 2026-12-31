import { describe, expect, it } from "vitest";
import { createPipeline, normalizeMarkdownSource, normalizeMdastText, normalizePastedText } from "../src/index.js";
import { pipeline } from "./helpers.js";

const ZWNJ = String.fromCharCode(0x200c);
const RLE = String.fromCharCode(0x202b);
const PDF = String.fromCharCode(0x202c);
const AR = "عليكم"; // Arabic yeh + kaf, no spaces so it can sit inside URLs
const FA = "علیکم";

describe("normalizeMarkdownSource", () => {
  it("normalizes prose in every prose container", () => {
    const src = `# ${AR}\n\n- ${AR}\n\n> ${AR}\n\n| ${AR} |\n| - |\n| ${AR} |\n\n[${AR}](https://x.com) **${AR}** *${AR}*\n`;
    expect(normalizeMarkdownSource(src, pipeline)).toBe(src.replaceAll(AR, FA));
  });

  it("never touches code, math, URLs, JSX attributes, expressions, ESM or front matter", () => {
    const src = [
      "---",
      `title: ${AR}`,
      "---",
      "",
      `import x from "${AR}"`,
      "",
      "```js",
      `const s = "${AR}";`,
      "```",
      "",
      `متن \`${AR}\` و $${AR}$ و [${AR}](https://x.com/${AR}) و https://x.com/${AR} و ![${AR}](./${AR}.png "${AR}")`,
      "",
      `<Badge title="${AR}" data={{ k: "${AR}" }}>${AR}</Badge>`,
      "",
      `{"${AR}"}`,
      "",
      "$$",
      AR,
      "$$",
      "",
      `[ref]: https://x.com/${AR} "${AR}"`,
      "",
    ].join("\n");
    const out = normalizeMarkdownSource(src, createPipeline({ allowEsm: true, allowExpressions: true }));
    const expected = src
      .replace(`[${AR}](https://x.com/${AR})`, `[${FA}](https://x.com/${AR})`)
      .replace(`>${AR}</Badge>`, `>${FA}</Badge>`);
    expect(out).toBe(expected);
  });

  it("keeps autolink literal text (it is the URL) but normalizes custom link text", () => {
    const src = `www.example.com/${AR} [${AR}](www.x.com)\n`;
    expect(normalizeMarkdownSource(src, pipeline)).toBe(`www.example.com/${AR} [${FA}](www.x.com)\n`);
  });

  it("preserves Arabic kaf and yeh inside URLs across bare links, bracket links, autolinks, and disabled autolinks", () => {
    const url = `https://example.com/path/${AR}`;
    const src = `ببینید ${url} و <${url}> و [${url}](${url}) و [متن ${AR}](${url}) و \`${AR}\`\n`;
    const expected = `ببینید ${url} و <${url}> و [${url}](${url}) و [متن ${FA}](${url}) و \`${AR}\`\n`;
    expect(normalizeMarkdownSource(src, pipeline)).toBe(expected);
    expect(normalizeMarkdownSource(src, createPipeline({ autolinks: false }))).toBe(expected);
  });

  it("normalizes callout titles", () => {
    expect(normalizeMarkdownSource(`> [!note] ${AR}\n> ${AR}\n`, pipeline)).toBe(`> [!note] ${FA}\n> ${FA}\n`);
  });

  it("cleans ZWNJ only where it is wrong", () => {
    const src = `کتاب${ZWNJ}${ZWNJ}ها و ${ZWNJ}نادرست و درست${ZWNJ} ولی کتاب${ZWNJ}**ها** و **کتاب**${ZWNJ}ها\n`;
    expect(normalizeMarkdownSource(src, pipeline)).toBe(
      `کتاب${ZWNJ}ها و نادرست و درست ولی کتاب${ZWNJ}**ها** و **کتاب**${ZWNJ}ها\n`,
    );
  });

  it("converts digits only when asked", () => {
    const src = "عدد ۱۲۳ و ١٢٣ و `١٢٣`\n";
    expect(normalizeMarkdownSource(src, pipeline)).toBe(src);
    expect(normalizeMarkdownSource(src, pipeline, { digits: "persian" })).toBe("عدد ۱۲۳ و ۱۲۳ و `١٢٣`\n");
    expect(normalizeMarkdownSource(src, pipeline, { digits: "latin" })).toBe("عدد 123 و 123 و `١٢٣`\n");
  });

  it("strips bidi controls and kashida from prose only", () => {
    const src = `متــن ${RLE}x${PDF} و \`${RLE}y\`\n`;
    expect(normalizeMarkdownSource(src, pipeline, { removeKashida: true })).toBe(`متن x و \`${RLE}y\`\n`);
  });

  it("falls back to a protected regex pass when the MDX does not parse", () => {
    const src = [
      `<Broken title="${AR}">`,
      "",
      `${AR} \`${AR}\` $${AR}$ https://x.com/${AR} [${AR}](./${AR})`,
      "",
      "```",
      AR,
      "```",
      "",
    ].join("\n");
    expect(pipeline.parse(src).tree).toBeNull();
    const expected = src.replace(`\n${AR} \``, `\n${FA} \``).replace(`[${AR}](`, `[${FA}](`);
    expect(normalizeMarkdownSource(src, pipeline)).toBe(expected);
  });

  it("is a no-op for already normalized text", () => {
    const src = "# سلام\n\nمتن **پررنگ** و `کد`.\n";
    expect(normalizeMarkdownSource(src, pipeline)).toBe(src);
  });
});

describe("normalizeMdastText", () => {
  it("rewrites prose text nodes in place with the same exclusions", () => {
    const tree = pipeline.parse(`${AR} \`${AR}\` [${AR}](https://x.com/${AR}) https://x.com/${AR} کتاب${ZWNJ}**ها**\n`).tree!;
    normalizeMdastText(tree);
    expect(pipeline.serialize(tree)).toBe(
      `${FA} \`${AR}\` [${FA}](https://x.com/${AR}) https://x.com/${AR} کتاب${ZWNJ}**ها**\n`,
    );
  });
});

describe("normalizePastedText", () => {
  it("returns code untouched", () => {
    expect(normalizePastedText(AR, pipeline, {}, { inCode: true })).toBe(AR);
  });
  it("normalizes prose but protects inline code in pasted markdown", () => {
    expect(normalizePastedText(`${AR} \`${AR}\``, pipeline, {}, { inCode: false })).toBe(`${FA} \`${AR}\``);
  });

  it("keeps shortcut and collapsed reference labels unchanged when pasting Markdown", () => {
    const definition = `\n\n[${AR}]: https://example.com/\n`;
    const sharedLabels = `[${AR}] and [${AR}][]`;
    const src = `${AR} ${sharedLabels} and [${AR}][${AR}]${definition}`;
    const expected = `${FA} ${sharedLabels} and [${FA}][${AR}]${definition}`;
    expect(normalizePastedText(src, pipeline)).toBe(expected);
  });

  it("keeps formatted text in reference labels that double as the link text", () => {
    const definition = `\n\n[**${AR}**]: https://example.com/\n`;
    const reference = `[**${AR}**][]`;
    expect(normalizePastedText(`${AR} ${reference}${definition}`, pipeline)).toBe(`${FA} ${reference}${definition}`);
  });
});
