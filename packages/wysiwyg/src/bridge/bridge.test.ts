import { describe, expect, it } from "vitest";
import { createComponentRegistry, createPipeline, type MdxComponentSpec } from "@raasta/core";
import { EditorState, TextSelection } from "prosemirror-state";
import type { Node as PMNode } from "prosemirror-model";
import { schema } from "../schema.js";
import {
  docToMarkdown,
  docToMdast,
  lineAtPos,
  mdastToDoc,
  parseDocument,
  parseMarkdownFragment,
  serializeBlock,
  serializeSlice,
  type BridgeOptions,
} from "./index.js";

const specs: MdxComponentSpec[] = [
  {
    name: "Alert",
    kind: "flow",
    hasChildren: true,
    props: { type: { type: "enum", options: ["info", "warning"] }, title: { type: "string", dir: "rtl" } },
  },
  { name: "Video", kind: "flow", hasChildren: false, props: { src: { type: "url" }, width: { type: "number" }, autoplay: { type: "boolean" } } },
  { name: "Badge", kind: "text", hasChildren: true, props: { color: { type: "string" } } },
  { name: "Chart", kind: "flow", hasChildren: false, props: { data: { type: "json" } } },
];

const opts: BridgeOptions = { pipeline: createPipeline(), registry: createComponentRegistry(specs) };

function load(source: string) {
  const tree = opts.pipeline.parse(source).tree;
  if (!tree) throw new Error("parse failed");
  return mdastToDoc(tree, source, opts);
}

function roundTrip(source: string) {
  const { doc, sourceMap } = load(source);
  doc.check();
  return docToMarkdown(doc, opts, sourceMap);
}

/** Replace the text of the first textblock containing `needle`. */
function editText(doc: PMNode, needle: string, replacement: string): PMNode {
  let state = EditorState.create({ doc, schema });
  let found = -1;
  doc.descendants((node, pos) => {
    if (found >= 0) return false;
    if (node.isText && node.text!.includes(needle)) {
      found = pos + node.text!.indexOf(needle);
      return false;
    }
    return true;
  });
  if (found < 0) throw new Error(`"${needle}" not found`);
  state = state.apply(state.tr.insertText(replacement, found, found + needle.length));
  return state.doc;
}

const FIXTURE_ARTICLE = `---
title: «راستا»؛ ویرایشگر فارسی
tags: [mdx, rtl]
---

# سلام *دنیا*، این یک **آزمایش** است

ویرایشگر «راستا» از نیم‌فاصله پشتیبانی می‌کند: می‌خواهم، کتاب‌ها و خانه‌ای.
این خط دوم همان پاراگراف است با \`inline code\` و [پیوند](https://example.com "عنوان").

> نقل‌قول فارسی
> با دو خط

* مورد اول
* مورد دوم با ~~خط‌خورده~~
    * زیرمورد

1) یک
2) دو

- [ ] کار انجام‌نشده
- [x] کار انجام‌شده

| ستون | Column | عدد |
|:-----|:------:|----:|
| الف  | B      | ۱۲  |
| ج    | D      | ۳۴  |

\`\`\`ts title="x.ts"
const x: number = 1; // کامنت
\`\`\`

$$
\\int_0^1 x^2\\,dx = \\frac{1}{3}
$$

فرمول درون‌خطی $E=mc^2$ وسط متن.

***

![تصویر](/img/a.png "عنوان تصویر")

متن با پانویس[^1] و [ارجاع][ref].

[ref]: https://example.com/ref
[^1]: توضیح پانویس.
`;

const FIXTURE_MDX = `import {Chart} from "./chart"

export const meta = {a: 1}

# مستند MDX

<Alert type="warning" title="هشدار">
  متن **مهم** داخل هشدار.

  - مورد
</Alert>

<Video src="https://example.com/v.mp4" width={640} autoplay />

<Chart data={{"labels": ["a", "b"], "values": [1, 2]}} />

<Unknown foo="bar">
  محتوای ناشناخته
</Unknown>

<div className="box">
  html-like
</div>

متن با <Badge color="red">برچسب *ویژه*</Badge> و <span>inline span</span> و {1 + 1} پایان.

{/* comment */}

<Alert type={variable}>غیرلفظی</Alert>
`;

const FIXTURES: Record<string, string> = {
  article: FIXTURE_ARTICLE,
  mdx: FIXTURE_MDX,
  empty: "",
  whitespace: "\n\n",
  noTrailingNewline: "# عنوان\n\nپاراگراف بدون خط پایانی",
  crlfish: "پاراگراف   \nبا شکست سخت\n\n\n\nسه خط خالی\n",
  leading: "\n\n# عنوان با فاصله در آغاز\n",
  quoteNested: "> نقل‌قول\n> > تودرتو\n> - فهرست در نقل‌قول\n>   ادامه\n",
  html: "<details>\n<summary>خلاصه</summary>\n\nمتن\n\n</details>\n",
  emphasisVariants: "_تأکید_ و __پررنگ__ و *دیگر* و **پررنگ‌تر**\n",
  setext: "عنوان ستکس\n==========\n\nزیرعنوان\n--------\n",
  indentedCode: "پاراگراف\n\n    indented code\n    line 2\n",
  calloutLike: "> [!warning]- عنوان هشدار\n> متن هشدار\n",
};

describe("bridge round-trip byte identity", () => {
  for (const [name, source] of Object.entries(FIXTURES)) {
    it(`untouched "${name}" is byte-identical`, () => {
      expect(roundTrip(source)).toBe(source);
    });
  }

  it("parse failure keeps the whole source in one raw island", () => {
    const source = "# x\n\n<Broken\n";
    const r = parseDocument(source, opts);
    expect(r.ok).toBe(false);
    expect(r.doc.firstChild!.type.name).toBe("raw_block");
    expect(docToMarkdown(r.doc, opts, r.sourceMap)).toBe(source);
  });
});

describe("bridge structure", () => {
  it("maps nodes to the schema", () => {
    const { doc } = load(FIXTURE_ARTICLE);
    const types: string[] = [];
    doc.forEach((n) => types.push(n.type.name));
    expect(types).toEqual([
      "frontmatter",
      "heading",
      "paragraph",
      "blockquote",
      "bullet_list",
      "ordered_list",
      "bullet_list",
      "table",
      "code_block",
      "math_block",
      "paragraph",
      "horizontal_rule",
      "paragraph",
      "paragraph",
      "raw_block",
      "raw_block",
    ]);
    const lists = [doc.child(4), doc.child(5), doc.child(6)];
    expect(lists[0]!.attrs).toMatchObject({ bullet: "*", tight: true });
    expect(lists[1]!.attrs).toMatchObject({ order: 1, delimiter: ")" });
    expect(lists[2]!.firstChild!.attrs.checked).toBe(false);
    expect(lists[2]!.lastChild!.attrs.checked).toBe(true);
    const table = doc.child(7);
    expect(table.firstChild!.firstChild!.type.name).toBe("table_header");
    expect(table.child(1).firstChild!.type.name).toBe("table_cell");
    expect([0, 1, 2].map((i) => table.firstChild!.child(i).attrs.align)).toEqual(["left", "center", "right"]);
    expect(doc.child(8).attrs).toMatchObject({ lang: "ts", meta: 'title="x.ts"' });
    let inlineMath = "";
    doc.child(10).forEach((c) => {
      if (c.type.name === "math_inline") inlineMath = c.attrs.tex;
    });
    expect(inlineMath).toBe("E=mc^2");
    expect(doc.child(14).attrs.format).toBe("markdown");
    expect(doc.child(14).textContent).toBe("[ref]: https://example.com/ref");
  });

  it("maps MDX: registered components, raw islands with exact source", () => {
    const { doc } = load(FIXTURE_MDX);
    const byType = (i: number) => doc.child(i);
    expect(byType(0).attrs.format).toBe("esm");
    expect(byType(0).textContent).toBe('import {Chart} from "./chart"');
    expect(byType(1).attrs.format).toBe("esm");
    const alert = byType(3);
    expect(alert.type.name).toBe("component_block");
    expect(alert.attrs.name).toBe("Alert");
    expect(alert.attrs.props).toEqual({ type: "warning", title: "هشدار" });
    expect(alert.firstChild!.type.name).toBe("paragraph");
    const video = byType(4);
    expect(video.type.name).toBe("component_block");
    expect(video.attrs.props).toEqual({ src: "https://example.com/v.mp4", width: 640, autoplay: true });
    const chart = byType(5);
    expect(chart.type.name).toBe("component_block");
    expect(chart.attrs.props).toEqual({ data: { labels: ["a", "b"], values: [1, 2] } });
    const unknown = byType(6);
    expect(unknown.type.name).toBe("raw_block");
    expect(unknown.attrs.format).toBe("jsx");
    expect(unknown.textContent).toBe('<Unknown foo="bar">\n  محتوای ناشناخته\n</Unknown>');
    expect(byType(7).attrs.format).toBe("jsx");
    const para = byType(8);
    const inline: Array<[string, unknown]> = [];
    para.forEach((c) => inline.push([c.type.name, c.attrs.format ?? c.attrs.name ?? c.text]));
    expect(inline).toContainEqual(["component_inline", "Badge"]);
    expect(inline).toContainEqual(["raw_inline", "jsx"]);
    expect(inline).toContainEqual(["raw_inline", "expression"]);
    let badgeChildren = "";
    para.forEach((c) => {
      if (c.type.name === "component_inline") badgeChildren = c.attrs.children;
    });
    expect(badgeChildren).toBe("برچسب *ویژه*");
    expect(byType(9).attrs.format).toBe("expression");
    const nonLiteral = byType(10);
    expect(nonLiteral.type.name === "raw_block" || nonLiteral.type.name === "paragraph").toBe(true);
  });

  it("nested raw islands drop container prefixes", () => {
    const source = "> <Unknown>\n>   x\n> </Unknown>\n\n- <Unknown>\n    y\n  </Unknown>\n";
    const { doc } = load(source);
    const quoteRaw = doc.child(0).firstChild!;
    expect(quoteRaw.type.name).toBe("raw_block");
    expect(quoteRaw.textContent).toBe("<Unknown>\n  x\n</Unknown>");
    const listRaw = doc.child(1).firstChild!.child(1);
    expect(listRaw.type.name).toBe("raw_block");
    expect(listRaw.textContent).toBe("<Unknown>\n  y\n</Unknown>");
  });
});

describe("bridge locality", () => {
  it("a one-word edit changes only that block", () => {
    const { doc, sourceMap } = load(FIXTURE_ARTICLE);
    const edited = editText(doc, "نقل‌قول فارسی", "نقل‌قول ویرایش‌شده");
    const out = docToMarkdown(edited, opts, sourceMap);
    expect(out).toBe(FIXTURE_ARTICLE.replace("نقل‌قول فارسی", "نقل‌قول ویرایش‌شده"));
  });

  it("edits keep exotic syntax of other blocks", () => {
    const source = "_الف_ و __ب__\n\nپاراگراف دوم\n\n* فهرست\n";
    const { doc, sourceMap } = load(source);
    const out = docToMarkdown(editText(doc, "دوم", "سوم"), opts, sourceMap);
    expect(out).toBe("_الف_ و __ب__\n\nپاراگراف سوم\n\n* فهرست\n");
  });

  it("keeps a single-newline gap when the block type is unchanged", () => {
    const source = "# عنوان\nپاراگراف\n";
    const { doc, sourceMap } = load(source);
    expect(docToMarkdown(editText(doc, "عنوان", "تیتر"), opts, sourceMap)).toBe("# تیتر\nپاراگراف\n");
  });

  it("re-serializes changed lists with their own marker", () => {
    const source = "* یک\n* دو\n\n1) الف\n2) ب\n";
    const { doc, sourceMap } = load(source);
    let out = docToMarkdown(editText(doc, "دو", "سه"), opts, sourceMap);
    expect(out).toBe("* یک\n* سه\n\n1) الف\n2) ب\n");
    out = docToMarkdown(editText(doc, "الف", "پ"), opts, sourceMap);
    expect(out).toBe("* یک\n* دو\n\n1) پ\n2) ب\n");
  });

  it("restores original bytes after an undo-like structural revert", () => {
    const source = "_الف_ پاراگراف\n\nدوم\n";
    const { doc, sourceMap } = load(source);
    const edited = editText(doc, "پاراگراف", "x");
    const reverted = editText(edited, "x", "پاراگراف");
    expect(reverted.firstChild).not.toBe(doc.firstChild);
    expect(docToMarkdown(reverted, opts, sourceMap)).toBe(source);
  });

  it("inserted and deleted blocks", () => {
    const source = "الف\n\nب\n\nج\n";
    const { doc, sourceMap } = load(source);
    let state = EditorState.create({ doc });
    const posB = doc.child(0).nodeSize;
    state = state.apply(state.tr.delete(posB, posB + doc.child(1).nodeSize));
    expect(docToMarkdown(state.doc, opts, sourceMap)).toBe("الف\n\nج\n");
    state = state.apply(state.tr.insert(posB, schema.nodes.heading.create({ level: 2 }, schema.text("جدید"))));
    expect(docToMarkdown(state.doc, opts, sourceMap)).toBe("الف\n\n## جدید\n\nج\n");
    state = state.apply(state.tr.insert(posB, schema.nodes.paragraph.create()));
    expect(docToMarkdown(state.doc, opts, sourceMap)).toBe("الف\n\n## جدید\n\nج\n");
  });

  it("edits inside components only touch that component", () => {
    const { doc, sourceMap } = load(FIXTURE_MDX);
    const out = docToMarkdown(editText(doc, "داخل هشدار", "درون هشدار"), opts, sourceMap);
    const before = FIXTURE_MDX.split("<Alert type=\"warning\"")[0]!;
    const after = FIXTURE_MDX.split("</Alert>\n\n")[1]!;
    expect(out.startsWith(before)).toBe(true);
    expect(out.endsWith(after)).toBe(true);
    expect(out).toContain('<Alert type="warning" title="هشدار">');
    expect(out).toContain("درون هشدار");
  });
});

describe("bridge serialization", () => {
  const blocks = [FIXTURE_ARTICLE, FIXTURE_MDX];
  it("re-serialized documents are idempotent", () => {
    for (const source of blocks) {
      const once = docToMarkdown(load(source).doc, opts);
      const twice = docToMarkdown(load(once).doc, opts);
      expect(twice).toBe(once);
    }
  });

  it("raw islands serialize verbatim even when their block changes", () => {
    const source = "متن <span   data-x='1'>a</span> و {foo( )} [^1]\n\n[^1]: پانویس\n";
    const { doc, sourceMap } = load(source);
    const out = docToMarkdown(editText(doc, "متن", "نوشته"), opts, sourceMap);
    expect(out).toBe(source.replace("متن", "نوشته"));
  });

  it("registered component props round-trip through attributes", () => {
    const { doc } = load(FIXTURE_MDX);
    const video = serializeBlock(doc.child(4), opts);
    expect(video).toMatch(/^<Video /);
    const reparsed = load(video).doc.firstChild!;
    expect(reparsed.attrs.props).toEqual({ src: "https://example.com/v.mp4", width: 640, autoplay: true });
    const chart = serializeBlock(doc.child(5), opts);
    expect(load(chart).doc.firstChild!.attrs.props).toEqual({ data: { labels: ["a", "b"], values: [1, 2] } });
  });

  it("component prop changes serialize through writeJsxAttributes", () => {
    const { doc, sourceMap } = load(FIXTURE_MDX);
    let state = EditorState.create({ doc });
    let pos = 0;
    for (let i = 0; i < 4; i++) pos += doc.child(i).nodeSize;
    state = state.apply(state.tr.setNodeAttribute(pos, "props", { src: "https://example.com/w.mp4", width: 320, autoplay: false }));
    const out = docToMarkdown(state.doc, opts, sourceMap);
    const line = out.split("\n").find((l) => l.startsWith("<Video"))!;
    const props = load(line).doc.firstChild!.attrs.props;
    expect(props).toEqual({ src: "https://example.com/w.mp4", width: 320, autoplay: false });
    expect(out.replace(line, "")).toBe(FIXTURE_MDX.replace('<Video src="https://example.com/v.mp4" width={640} autoplay />', ""));
  });

  it("inline component children round-trip", () => {
    const { doc, sourceMap } = load("متن <Badge color=\"red\">برچسب *ویژه*</Badge> پایان\n");
    const edited = editText(doc, "پایان", "انتها");
    expect(docToMarkdown(edited, opts, sourceMap)).toBe('متن <Badge color="red">برچسب *ویژه*</Badge> انتها\n');
  });

  it("serializes without a source map", () => {
    const { doc } = load("# عنوان\n\n- الف\n- ب\n");
    expect(docToMarkdown(doc, opts)).toBe("# عنوان\n\n- الف\n- ب\n");
  });

  it("docToMdast yields semantic nodes for raw islands", () => {
    const { doc } = load("<Unknown x=\"1\" />\n\nexport const a = 1\n");
    const tree = docToMdast(doc, opts);
    expect(tree.children.map((c) => c.type)).toEqual(["mdxJsxFlowElement", "mdxjsEsm"]);
  });

  it("callouts serialize to the Obsidian form", () => {
    const callout = schema.nodes.callout.create(
      { kind: "tip", title: "نکته", fold: "-" },
      schema.nodes.paragraph.create(null, schema.text("بدنه")),
    );
    const out = serializeBlock(callout, opts);
    expect(out.startsWith("> [!tip]- نکته")).toBe(true);
    expect(out).toContain("بدنه");
  });

  it("snippets parse into fragments and slices serialize back", () => {
    const frag = parseMarkdownFragment("**پررنگ** و `کد`", opts, { inline: true });
    expect(frag.childCount).toBe(3);
    expect(frag.firstChild!.marks[0]!.type.name).toBe("strong");
    const blocksFrag = parseMarkdownFragment("# الف\n\n- ب\n", opts);
    expect(blocksFrag.childCount).toBe(2);
    const doc = schema.nodes.doc.create(null, blocksFrag);
    expect(serializeSlice(doc.slice(0, doc.content.size), opts)).toBe("# الف\n\n- ب");
    const inlineSlice = doc.slice(1, 3);
    expect(serializeSlice(inlineSlice, opts)).toBe("ال");
  });

  it("omits unnecessary bracket escapes while keeping required ones", () => {
    for (const src of [
      "a [b] c\n",
      "سلام (دنیا) و [فهرست] پایان\n",
      "**[x]** y\n",
      "text with ] and [ alone\n",
    ]) {
      const { doc } = load(src);
      expect(serializeSlice(doc.slice(0, doc.content.size), opts)).toBe(src.trimEnd());
      expect(docToMarkdown(doc, opts)).toBe(src);
    }

    // Necessary escapes stay intact so literal text never re-parses as Markdown constructs.
    const literalLink = schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text("[link](/path)")));
    const literalLinkOut = serializeSlice(literalLink.slice(0, literalLink.content.size), opts);
    expect(opts.pipeline.parse(literalLinkOut).tree!.children[0]).toMatchObject({
      type: "paragraph",
      children: [{ type: "text", value: "[link](/path)" }],
    });

    const nestedBracketLink = schema.nodes.doc.create(
      null,
      schema.nodes.paragraph.create(null, schema.text("[nested]", [schema.marks.link.create({ href: "https://example.com" })])),
    );
    expect(serializeSlice(nestedBracketLink.slice(0, nestedBracketLink.content.size), opts)).toBe("[\\[nested\\]](https://example.com)");

    const mixed = schema.nodes.doc.create(
      null,
      schema.nodes.paragraph.create(null, [
        schema.text("[plain] و "),
        schema.text("[nested]", [schema.marks.link.create({ href: "https://example.com" })]),
      ]),
    );
    expect(serializeSlice(mixed.slice(0, mixed.content.size), opts)).toBe("[plain] و [\\[nested\\]](https://example.com)");

    const literalCallout = schema.nodes.doc.create(
      null,
      schema.nodes.blockquote.create(null, schema.nodes.paragraph.create(null, schema.text("[!note] x"))),
    );
    expect(serializeSlice(literalCallout.slice(0, literalCallout.content.size), opts)).toBe("> \\[!note] x");

    const literalTask = schema.nodes.doc.create(
      null,
      schema.nodes.bullet_list.create(null, schema.nodes.list_item.create({ checked: null }, schema.nodes.paragraph.create(null, schema.text("[ ] task")))),
    );
    expect(serializeSlice(literalTask.slice(0, literalTask.content.size), opts)).toBe("- \\[ ] task");

    const literalDef = schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text("[r]: /path")));
    const literalDefOut = serializeSlice(literalDef.slice(0, literalDef.content.size), opts);
    expect(opts.pipeline.parse(literalDefOut).tree!.children[0]).toMatchObject({
      type: "paragraph",
      children: [{ type: "text", value: "[r]: /path" }],
    });

    const literalFootnote = schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text("[^1]")));
    expect(serializeSlice(literalFootnote.slice(0, literalFootnote.content.size), opts)).toBe("\\[^1]");

    const codeBracket = schema.nodes.doc.create(
      null,
      schema.nodes.paragraph.create(null, schema.text("\\[x]", [schema.marks.code.create()])),
    );
    expect(serializeSlice(codeBracket.slice(0, codeBracket.content.size), opts)).toBe("`\\[x]`");

    // Partial list slices stay a single list instead of splitting into separate lists.
    const tasks = load("- [ ] task\n- [x] done\n").doc;
    expect(serializeSlice(tasks.slice(1, tasks.content.size - 1), opts)).toBe("- [ ] task\n- [x] done");
  });
});

describe("line mapping", () => {
  it("maps positions to source lines", () => {
    const source = "# الف\n\nپاراگراف\nدوم\n\n```js\na\nb\n```\n";
    const { doc, sourceMap } = load(source);
    expect(lineAtPos(doc, 1, sourceMap, opts.pipeline)).toBe(1);
    const p = doc.child(0).nodeSize + 1;
    expect(lineAtPos(doc, p, sourceMap, opts.pipeline)).toBe(3);
    expect(lineAtPos(doc, p + "پاراگراف\nد".length, sourceMap, opts.pipeline)).toBe(4);
    const code = p - 1 + doc.child(1).nodeSize + 1;
    expect(lineAtPos(doc, code, sourceMap, opts.pipeline)).toBe(7);
    expect(lineAtPos(doc, code + 2, sourceMap, opts.pipeline)).toBe(8);
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 1) });
    const edited = state.apply(state.tr.insertText("\n\n\n", 1)).doc;
    expect(lineAtPos(edited, code + 3 + 2, sourceMap, opts.pipeline)).toBe(11);
  });
});

describe("plain Markdown (format: md)", () => {
  const md: BridgeOptions = { pipeline: createPipeline({ format: "md" } as never), registry: createComponentRegistry(specs) };
  const SOURCE = `# یادداشت

<div align="center">
  <img src="logo.png" alt="لوگو">
</div>

متن با <kbd>Ctrl</kbd> و {آکولاد} و <Alert> که JSX نیست.

<!-- توضیح -->

> نقل با <br> خام
`;

  function loadMd(source: string) {
    const tree = md.pipeline.parse(source).tree!;
    return mdastToDoc(tree, source, md);
  }

  it("maps HTML to byte-preserved html islands", () => {
    const { doc, sourceMap } = loadMd(SOURCE);
    expect(docToMarkdown(doc, md, sourceMap)).toBe(SOURCE);
    const block = doc.child(1);
    expect(block.type.name).toBe("raw_block");
    expect(block.attrs.format).toBe("html");
    expect(block.textContent).toBe('<div align="center">\n  <img src="logo.png" alt="لوگو">\n</div>');
    const inline: string[] = [];
    doc.child(2).forEach((c) => {
      if (c.type.name === "raw_inline") inline.push(`${c.attrs.format}:${c.attrs.value}`);
    });
    expect(inline).toEqual(["html:<kbd>", "html:</kbd>", "html:<Alert>"]);
    expect(doc.child(3).attrs.format).toBe("html");
  });

  it("edits keep inline HTML verbatim and braces unescaped", () => {
    const { doc, sourceMap } = loadMd(SOURCE);
    const out = docToMarkdown(editText(doc, "متن با", "نوشته با"), md, sourceMap);
    expect(out).toBe(SOURCE.replace("متن با", "نوشته با"));
  });
});
