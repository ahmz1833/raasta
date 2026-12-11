import type { PhrasingContent, Root } from "mdast";
import { describe, expect, it } from "vitest";
import { createPipeline, serializeFragment } from "../src/index.js";
import { pipeline, roundTrip, stripPositions } from "./helpers.js";

const ZWNJ = "\u200c";
const t = (value: string): PhrasingContent => ({ type: "text", value });
const strong = (...children: PhrasingContent[]): PhrasingContent => ({ type: "strong", children });
const em = (...children: PhrasingContent[]): PhrasingContent => ({ type: "emphasis", children });
const para = (...children: PhrasingContent[]): Root => ({ type: "root", children: [{ type: "paragraph", children }] });

/** Serialize a tree and prove it parses back to the same tree. */
function serializeChecked(tree: Root, p = pipeline): string {
  const out = p.serialize(tree);
  const back = p.parse(out);
  expect(back.tree, out).not.toBeNull();
  expect(stripPositions(back.tree)).toEqual(stripPositions(tree));
  return out;
}

describe("Persian-safe emphasis serialization", () => {
  it.each([
    ["ZWNJ suffix after emphasis", para(em(t("کتاب")), t(`${ZWNJ}ها`)), `*کتاب*${ZWNJ}ها\n`],
    ["Persian comma after strong", para(strong(t("سلام")), t("،")), "**سلام**،\n"],
    ["ZWNJ prefix before strong", para(t(`کتاب${ZWNJ}`), strong(t("ها"))), `کتاب${ZWNJ}**ها**\n`],
    ["semicolon after strong", para(strong(t("درست")), t("؛ بله")), "**درست**؛ بله\n"],
    ["question mark after strong", para(strong(t("درست")), t("؟")), "**درست**؟\n"],
  ])("%s", (_name, tree, expected) => {
    expect(serializeChecked(tree)).toBe(expected);
  });

  it("encodes a ZWNJ after punctuation-ended strong as &zwnj; (readable and flanking-correct)", () => {
    const out = serializeChecked(para(strong(t("«متن»")), t(`${ZWNJ}ها`)));
    expect(out).toBe("**«متن»**&zwnj;ها\n");
  });

  it("encodes ZWNJ before punctuation-started emphasis", () => {
    const out = serializeChecked(para(t(`می${ZWNJ}`), em(t("«روم»"))));
    expect(out).toBe("می&zwnj;*«روم»*\n");
  });

  it("keeps guillemets inside strong next to spaces readable", () => {
    expect(serializeChecked(para(t("این "), strong(t("«متن»")), t(" است")))).toBe("این **«متن»** است\n");
  });

  it("falls back to a hex reference only for a letter glued to punctuation-started strong", () => {
    const out = serializeChecked(para(t("کتاب"), strong(t("«ها»"))));
    expect(out).toBe("کتا&#x628;**«ها»**\n");
  });

  it("moves edge whitespace out of strong/emphasis instead of encoding it", () => {
    const out = pipeline.serialize(para(t("الف"), strong(t(" ب ")), t("پ")));
    expect(out).toBe("الف **ب** پ\n");
    // Nested runs: to-markdown switches the inner marker to keep `***` unambiguous.
    expect(pipeline.serialize(para(em(t("x "), strong(t("y "))), t("z")))).toBe("*x __y__* z\n");
  });

  it("drops whitespace-only attention", () => {
    expect(pipeline.serialize(para(t("a"), strong(t(" ")), t("b")))).toBe("a b\n");
  });

  it("does not mutate the input tree", () => {
    const tree = para(strong(t(" x ")));
    const before = JSON.stringify(tree);
    pipeline.serialize(tree);
    expect(JSON.stringify(tree)).toBe(before);
  });

  it("leaves literal &#x200C; in code untouched", () => {
    const tree = para(strong(t("«a»")), t(`${ZWNJ}b `), { type: "inlineCode", value: "&#x200C;" });
    const out = serializeChecked(tree);
    expect(out).toContain("`&#x200C;`");
  });
});

describe("escaping", () => {
  it("never escapes Persian characters", () => {
    const text = "سلام، دنیا! «نقل» ؛ ؟ ۱۲۳ ـ ي ك";
    expect(serializeChecked(para(t(text)))).toBe(text + "\n");
  });

  it("escapes { and < in prose under MDX", () => {
    expect(serializeChecked(para(t("a { b } < c")))).toBe("a \\{ b } \\< c\n");
  });

  it("does not escape { in plain Markdown mode", () => {
    const md = createPipeline({ format: "md" });
    expect(serializeChecked(para(t("a { b }")), md)).toBe("a { b }\n");
  });

  it("still escapes { and < for .mdx files parsed without JSX (customJsx off)", () => {
    const noJsx = createPipeline({ mdx: false });
    expect(roundTrip("a {b} c\n", noJsx)).toBe("a \\{b} c\n");
  });

  it("escapes $ when math is on", () => {
    expect(serializeChecked(para(t("قیمت $5 و $6")))).toBe("قیمت \\$5 و \\$6\n");
  });
});

describe("deterministic options", () => {
  it("uses -, *, **, ``` and one-space list indent", () => {
    const src = "* a\n* b\n\n__s__ _e_\n\n~~~js\nx\n~~~\n\n1)  one\n";
    expect(roundTrip(src)).toBe("- a\n- b\n\n**s** *e*\n\n```js\nx\n```\n\n1. one\n");
  });

  it("keeps GFM autolink literals bare, but not when context would change them", () => {
    expect(roundTrip("see https://x.com/a. and www.y.org\n")).toBe("see https://x.com/a. and www.y.org\n");
    const tree = para(t("abc"), { type: "link", url: "https://x.com", title: null, children: [t("https://x.com")] });
    expect(serializeChecked(tree)).toBe("abc[https://x.com](https://x.com)\n");
    // GFM only refuses ASCII letters before a protocol, so Persian text may touch it.
    const tree3 = para(t("پیش"), { type: "link", url: "https://x.com", title: null, children: [t("https://x.com")] });
    expect(serializeChecked(tree3)).toBe("پیشhttps://x.com\n");
    const tree2 = para({ type: "link", url: "https://x.com", title: null, children: [t("https://x.com")] }, t("/more"));
    expect(serializeChecked(tree2)).toBe("[https://x.com](https://x.com)/more\n");
  });

  it("never emits <url> autolinks (invalid in MDX)", () => {
    const md = createPipeline({ format: "md" });
    expect(roundTrip("<https://x.com>\n", md)).toBe("https://x.com\n");
    expect(roundTrip("<mailto:a@b.co>\n", md)).toBe("[mailto:a@b.co](mailto:a@b.co)\n");
  });

  it("serializes JSX attributes with double quotes and expressions", () => {
    expect(roundTrip('<Badge color=\'x\' n={1}>متن</Badge>\n')).toBe('<Badge color="x" n={1}>متن</Badge>\n');
  });
});

describe("callout serialization", () => {
  it("joins a leading paragraph to the marker line and separates other blocks", () => {
    const tree: Root = {
      type: "root",
      children: [
        { type: "callout", kind: "note", title: "عنوان", fold: null, children: [{ type: "paragraph", children: [t("متن")] }] },
        { type: "callout", kind: "tip", title: null, fold: "-", children: [{ type: "thematicBreak" }] },
        { type: "callout", kind: "warning", title: "a\nb", fold: "+", children: [] },
      ],
    };
    const out = serializeChecked({
      ...tree,
      children: tree.children.slice(0, 2),
    });
    expect(out).toBe("> [!note] عنوان\n> متن\n\n> [!tip]-\n>\n> ---\n");
    expect(pipeline.serialize(tree)).toContain("> [!warning]+ a b\n");
  });

  it("preserves the source spelling of GitHub alert kinds", () => {
    expect(roundTrip("> [!NOTE]\n> x\n")).toBe("> [!NOTE]\n> x\n");
    const tree = pipeline.parse("> [!NOTE]\n> x\n").tree!;
    expect(tree.children[0]).toMatchObject({ type: "callout", kind: "note" });
  });

  it("guards against a body line that would form a setext heading", () => {
    const tree: Root = {
      type: "root",
      children: [{ type: "callout", kind: "note", title: "t", fold: null, children: [{ type: "paragraph", children: [t("===")] }] }],
    };
    const out = pipeline.serialize(tree);
    const back = pipeline.parse(out).tree!;
    expect(back.children[0]).toMatchObject({ type: "callout", title: "t" });
    expect(pipeline.serialize(back)).toBe(out);
  });

  it("does not lift escaped markers or disabled callouts", () => {
    expect(pipeline.parse("> \\[!note] x\n").tree!.children[0]!.type).toBe("blockquote");
    expect(createPipeline({ callouts: false }).parse("> [!note] x\n").tree!.children[0]!.type).toBe("blockquote");
  });

  it("handles a hard break after the title and inline markup in the title", () => {
    const tree = pipeline.parse("> [!note] **عنوان** مهم\\\n> بدنه\n").tree!;
    expect(tree.children[0]).toMatchObject({
      type: "callout",
      title: "**عنوان** مهم",
      children: [{ type: "paragraph", children: [{ type: "text", value: "بدنه" }] }],
    });
  });

  it("maps the split body text to correct source positions", () => {
    const src = "- > [!note] t\n  > body\n";
    const tree = pipeline.parse(src).tree!;
    const text = (tree.children[0] as any).children[0].children[0].children[0].children[0];
    expect(text.value).toBe("body");
    expect(src.slice(text.position.start.offset, text.position.end.offset)).toBe("body");
    expect(text.position.start).toMatchObject({ line: 2, column: 5 });
  });
});

describe("serializeFragment", () => {
  it("serializes phrasing without a trailing newline", () => {
    expect(serializeFragment(pipeline, [strong(t("پررنگ")), t(" متن")])).toBe("**پررنگ** متن");
  });
  it("serializes block nodes", () => {
    expect(
      serializeFragment(pipeline, [
        { type: "heading", depth: 2, children: [t("ع")] },
        { type: "paragraph", children: [t("م")] },
      ]),
    ).toBe("## ع\n\nم");
  });
});
