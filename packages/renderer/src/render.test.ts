import { describe, expect, it, vi } from "vitest";
import type { MdxComponentSpec } from "@raasta/core";
import { createPipeline, DEFAULT_LOCALE, en, fa } from "@raasta/core";
import { wrapAttachedSymbols } from "./bidi.js";
import {
  blockSpacing,
  katexCss,
  KATEX_FONTS_CDN,
  rendererCss,
  renderToDom,
  renderToHtml,
  toHast,
  type RenderOptions,
} from "./index.js";

/** Collapse KaTeX markup so snapshots stay readable and stable across KaTeX patch releases. */
function stripKatex(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  for (const k of doc.querySelectorAll(".katex")) {
    const tex = k.querySelector("annotation")?.textContent ?? "";
    k.replaceWith(doc.createTextNode(`[katex ${tex.trim()}]`));
  }
  return doc.body.innerHTML;
}

/** The rendered page, for checks that ignore attribute order and unrelated attributes. */
const page = (md: string, options?: RenderOptions) =>
  new DOMParser().parseFromString(renderToHtml(md, options), "text/html").body;
const dirOf = (md: string, selector = "p", options?: RenderOptions) =>
  page(md, options).querySelector(selector)?.getAttribute("dir");

const ARTICLE = `---
title: آزمایش
---

# راهنمای نصب Raasta

برای نصب، دستور \`pnpm add @raasta/editor\` را اجرا کنید. نسخهٔ ۱٫۲ از ویرایشگر WYSIWYG پشتیبانی می‌کند.

## فهرست کارها

- [x] نصب بسته
- [ ] پیکربندی \`preset\`
- Configure the **toolbar**

1. مرحلهٔ اول
2. مرحلهٔ دوم

> نقل‌قول فارسی با English words در میانه.

> [!tip] نکته
> از میان‌بر <kbd>Ctrl</kbd>+<kbd>/</kbd> استفاده کنید.

| ویژگی | Status | توضیح |
| :--- | :---: | ---: |
| ریاضی | ✓ | KaTeX |
| 123 | done | — |

فرمول $E = mc^2$ مشهور است.

$$
\\int_0^1 x\\,dx = \\tfrac{1}{2}
$$

\`\`\`js
console.log("سلام");
\`\`\`

***

پیوند به https://example.com/path?q=1 و [مستندات](https://raasta.dev).
`;

describe("snapshots", () => {
  it("renders a representative Persian article", () => {
    expect(stripKatex(renderToHtml(ARTICLE, { sourceLines: true, locale: "fa" }))).toMatchSnapshot();
  });

  it("renders an English doc in ltr", () => {
    expect(renderToHtml("# Hello\n\nSome longer English text with فارسی inside.\n\n> [!warning]\n> Careful", { locale: "en" })).toMatchSnapshot();
  });

  it("renders MDX components and unknown components", () => {
    const components: MdxComponentSpec[] = [
      { name: "Note", kind: "flow", hasChildren: true },
      { name: "Badge", kind: "text", hasChildren: false, render: (ctx) => `<span class="rst-badge">${String(ctx.props.label)}</span>` },
    ];
    const src = `<Note type="info">\n  یادداشت **مهم**\n</Note>\n\nمتن <Badge label="جدید" /> ادامه\n\n<Unknown>\n  فرزند\n</Unknown>\n`;
    expect(renderToHtml(src, { components, locale: "en" })).toMatchSnapshot("render target");
    expect(renderToHtml(src, { components, locale: "en", target: "editor" })).toMatchSnapshot("editor target");
  });
});

describe("bidi", () => {
  it("gives blocks dir from their first strong character, ignoring code and math", () => {
    const body = page("`code` فارسی\n\n$x$ English\n\n# Title\n\n- مورد\n- item\n\n| a | ستون |\n|---|---|\n| ۱ | x |");
    const dirs = (selector: string) => [...body.querySelectorAll<HTMLElement>(selector)].map((el) => el.dir);
    expect(dirs("p")).toEqual(["rtl", "ltr"]);
    expect(dirs("p > code, p > .rst-math")).toEqual(["ltr", "ltr"]);
    expect(dirs("h1")).toEqual(["ltr"]);
    expect(dirs("li")).toEqual(["rtl", "ltr"]);
    expect(dirs("th")).toEqual(["ltr", "rtl"]);
    expect(dirs("td")).toEqual(["rtl", "ltr"]);
  });

  it("orders columns by the first row with prose, independently of cell direction", () => {
    const md = [
      "| Key | نام خانوادگی |",
      "| --- | --- |",
      "| Name | 123 |",
      "",
      "| 1 | 2 |",
      "| --- | --- |",
      "| کتاب | 4 |",
      "",
      "| English | Name |",
      "| --- | --- |",
      "| فارسی | 5 |",
    ].join("\n");
    const tables = renderToDom(md).querySelectorAll("table");
    expect([...tables].map((table) => table.dir)).toEqual(["rtl", "rtl", "ltr"]);
    expect([...tables[0]!.querySelectorAll("td")].map((cell) => cell.dir)).toEqual(["ltr", "rtl"]);
    expect([...tables[2]!.querySelectorAll("td")].map((cell) => cell.dir)).toEqual(["rtl", "ltr"]);
  });

  it("respects explicit HTML table direction and skips inline code when counting header text", () => {
    const src = '<table dir="ltr"><tr><td>فارسی</td></tr></table>';
    expect(renderToDom(src, { format: "md" }).querySelector("table")?.dir).toBe("ltr");
    const md = "|`aVeryLongIdentifier`| نام |\n|---|---|\n|1|2|";
    const table = renderToDom(md).querySelector("table")!;
    expect(table.dir).toBe("rtl");
    expect(table.querySelector("th")?.dir).toBe("ltr");
  });

  it("opts into paragraph justification independently of the wrapper", () => {
    expect(renderToHtml("Text")).not.toContain("data-rst-justify");
    const body = page("# Title\n\nText", { justifyParagraphs: true, wrapper: false });
    expect(body.querySelector("p")!.hasAttribute("data-rst-justify")).toBe(true);
    expect(body.querySelector("h1")!.hasAttribute("data-rst-justify")).toBe(false);
  });

  it("falls back to options.dir for neutral leading blocks", () => {
    expect(dirOf("123", "p", { locale: "en" })).toBe("ltr");
    expect(dirOf("123", "p", { dir: "rtl" })).toBe("rtl");
    expect(dirOf("123", "p", { locale: "fa" })).toBe("rtl");
  });

  it("keeps list markers on the side of their own label, independent of nested content", () => {
    const doc = renderToDom("- Top\n  - یک زیرشاخهٔ طولانی\n- 12\n\n1. الف\n   1. long English branch");
    expect([...doc.querySelectorAll("li")].map((li) => li.dir)).toEqual(["ltr", "rtl", "ltr", "rtl", "ltr"]);
    const loose = renderToDom("- [ ] A\n\n  یک پاراگراف طولانی\n\n- `npm`\n  - سلام");
    expect([...loose.querySelectorAll("li")].map((li) => li.dir)).toEqual(["ltr", "ltr", "rtl"]);
  });

  it("isolates URLs-as-text and keeps code/math blocks ltr", () => {
    const body = page("سلام https://example.com\n\n```\nx\n```\n\n$$\na\n$$");
    for (const selector of ["p > a", "pre", ".rst-math-display"]) {
      expect(body.querySelector<HTMLElement>(selector)?.dir, selector).toBe("ltr");
    }
  });

  it("respects explicit dir on raw HTML", () => {
    expect(dirOf('<p dir="ltr">سلام</p>', "p", { format: "md" })).toBe("ltr");
    expect(dirOf('<p dir="rtl">Hello</p>', "p", { format: "md" })).toBe("rtl");
    expect(dirOf('<div dir="ltr">سلام</div>', "div div")).toBe("ltr");
    expect(dirOf('<div dir="rtl">Hello</div>', "div div")).toBe("rtl");
  });

  it("follows the prose and skips the text of URL links", () => {
    expect(dirOf("React یک کتابخانهٔ رابط کاربری است")).toBe("rtl");
    expect(dirOf("سلام here is a much longer English sentence")).toBe("ltr");
    // URL-text autolink is skipped so a long URL does not flip a short Persian block.
    const url = "https://example.com/very/long/url/path/here";
    expect(dirOf(`${url} سلام`)).toBe("rtl");
    expect(dirOf(`${url} سلام`, `a[href="${url}"]`)).toBe("ltr");
  });

  it("honors leading LRM/RLM/ALM overrides on the first prose text node", () => {
    expect(dirOf("\u200Eسلام دنیا")).toBe("ltr");
    expect(dirOf("\u200FHello world")).toBe("rtl");
    expect(dirOf("\u061CHello world")).toBe("rtl");
    expect(dirOf("**\u200Eسلام دنیا**")).toBe("ltr");
    expect(dirOf("- [ ] \u200Eسلام دنیا", "li")).toBe("ltr");
    // Mid-block LRM does not override block direction.
    expect(dirOf("سلام \u200Eدنیا")).toBe("rtl");
    expect(page("سلام \u200Eدنیا").textContent).toContain("سلام \u200Eدنیا");
  });

  it("wrapper carries dir and lang", () => {
    const wrapper = page("x", { locale: "en" }).querySelector<HTMLElement>(".rst-content")!;
    expect(wrapper.dir).toBe("ltr");
    expect(wrapper.lang).toBe("en");
    expect(page("x", { wrapper: false }).querySelector(".rst-content")).toBeNull();
  });
});

describe("source lines", () => {
  it("annotates top-level blocks, list items and table rows", () => {
    const body = page("# a\n\npara\nline2\n\n- x\n- y\n\n| h |\n|---|\n| 1 |\n| 2 |", { sourceLines: true });
    const lines = (selector: string) =>
      [...body.querySelectorAll<HTMLElement>(selector)].map(
        (el) => `${el.dataset.sourceLine}-${el.dataset.sourceEndLine}`,
      );
    expect(lines("h1")).toEqual(["1-1"]);
    expect(lines("p")).toContain("3-4");
    expect(lines("li")).toEqual(["6-6", "7-7"]);
    expect(lines("table")).toEqual(["9-12"]);
    expect(lines("tbody tr")).toEqual(["11-11", "12-12"]);
  });
  it("is off by default", () => {
    expect(renderToHtml("# a")).not.toContain("data-source-line");
  });
});

describe("content handling", () => {
  it("uses the tree-only parser when available and supports custom parse-only pipelines", () => {
    const pipeline = createPipeline();
    const parse = vi.spyOn(pipeline, "parse");
    const html = renderToHtml("Hello", { pipeline });
    expect(parse).not.toHaveBeenCalled();
    const { parseTree, ...custom } = pipeline;
    expect(renderToHtml("Hello", { pipeline: custom })).toBe(html);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("drops frontmatter", () => {
    expect(renderToHtml("---\na: 1\n---\n\nx")).not.toContain("a: 1");
  });

  it("lifts callouts with localized default titles and foldable variant", () => {
    const body = page("> [!warning]\n> متن\n\n> [!note]- بسته\n> body", { locale: "fa" });
    const warning = body.querySelector<HTMLElement>('.rst-callout[data-callout="warning"]')!;
    expect(warning.dir).toBe("rtl");
    const title = warning.querySelector<HTMLElement>(".rst-callout-title")!;
    expect(title.textContent).toBe(fa["callout.warning"]);
    expect(title.dir).toBe("rtl");
    const note = body.querySelector<HTMLDetailsElement>('details.rst-callout[data-callout="note"]')!;
    expect(note.open).toBe(false);
    expect(note.dataset.calloutFold).toBe("-");
    expect(note.querySelector("summary.rst-callout-title")!.textContent).toBe("بسته");
  });

  it("leaves math as escaped TeX when math is off", () => {
    const body = page("$a<b$\n\n$$\nx\n$$", { math: false });
    const code = body.querySelector<HTMLElement>("code.language-math")!;
    expect(code.textContent).toBe("a<b");
    expect(code.dir).toBe("ltr");
    expect(body.querySelector(".katex")).toBeNull();
  });

  it("renders KaTeX errors without throwing", () => {
    expect(renderToHtml("$\\frac{$")).toContain("katex");
  });

  it("drops raw HTML when rawHtml is false", () => {
    const body = page("<b>x</b> y\n\n<div>z</div>", { rawHtml: false, wrapper: false, pipeline: { mdx: false } });
    expect(body.querySelector("b, div")).toBeNull();
  });

  it("previews broken MDX as plain markdown instead of failing", () => {
    expect(page("<Note>\n\n**پررنگ**").querySelector("strong")!.textContent).toBe("پررنگ");
  });

  it("accepts an mdast root and a pre-built pipeline", () => {
    const pipeline = createPipeline({ math: false });
    const tree = pipeline.parse("# سلام").tree!;
    expect(renderToHtml(tree, { pipeline })).toContain("<h1");
    expect(toHast(tree).type).toBe("root");
  });

  it("rewrites image URLs with sync resolveUrl", () => {
    const html = renderToHtml("![a](s3://bucket/a.png)", { resolveUrl: (u) => u.replace("s3://bucket/", "https://cdn.example/") });
    expect(html).toContain('src="https://cdn.example/a.png"');
  });

  it("uses an explicit syntax palette and otherwise inherits the host color scheme", () => {
    const src = "```js\nconst id = 12\n```";
    const scheme = (options?: RenderOptions) =>
      page(src, options).querySelector("pre code")?.getAttribute("data-rst-scheme");
    expect(scheme()).toBeNull();
    expect(scheme({ theme: "dark" })).toBe("dark");
    expect(scheme({ theme: "light" })).toBe("light");
  });

  it("highlights attached fence metadata without passing it through as CSS", () => {
    const src = ["```ts{1}", "const value = client.fetch(user.id) ?? null;", "```"].join("\n");
    for (const root of [page(src), renderToDom(src)]) {
      const code = root.querySelector("code.language-ts");
      expect(code?.querySelector(".tok-function")?.textContent).toBe("fetch");
      expect(code?.querySelector(".tok-propertyName")?.textContent).toBe("id");
      expect(code?.querySelector(".tok-null")?.textContent).toBe("null");
      expect(code?.textContent).toBe("const value = client.fetch(user.id) ?? null;\n");
    }
  });

  it("highlights known fenced code after sanitization without interpreting its contents", () => {
    const text = '# می‌روم\nprint("</code><img src=x onerror=alert(1)>")';
    const src = ["```PY title=test", text, "```"].join("\n");
    expect(page(src).querySelector(".tok-comment")!.textContent).toBe("# می‌روم");
    expect(page(src).querySelector("img")).toBeNull();
    const fragment = renderToDom(src);
    expect(fragment.querySelector("code")?.textContent).toBe(text + "\n");
    expect(fragment.querySelector("code .tok-string")?.textContent).toContain("</code><img");
    expect(fragment.querySelector("img")).toBeNull();
  });

  it("keeps language labels outside code and localizes clipboard errors for unlabeled fences", async () => {
    const src = ["```c++ title=example", "return 1;", "```", "", "```", "sample", "```", "", "`inline`"].join("\n");
    const fragment = renderToDom(src, { locale: "fa" });
    const buttons = fragment.querySelectorAll<HTMLButtonElement>(".rst-code-copy");
    expect(buttons).toHaveLength(2);
    expect(fragment.querySelector(".rst-code-language")?.textContent).toBe("c++");
    expect(fragment.querySelector("pre")?.textContent).toBe("return 1;\n");
    const button = buttons[1]!;
    expect(button.textContent).toBe("");
    const original = button.getAttribute("aria-label");
    expect(original).toBeTruthy();
    expect(original).not.toBe("Copy");
    vi.useFakeTimers();
    try {
      button.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(button.dataset.state).toBe("copyFailed");
      expect(button.getAttribute("aria-label")).not.toBe(original);
      await vi.runAllTimersAsync();
      expect(button.getAttribute("aria-label")).toBe(original);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps unknown, unlabeled, oversized and inline code as plain text", () => {
    for (const info of ["", "unknown", "text", "__proto__"]) {
      const code = renderToDom(["```" + info, "return 1", "```"].join("\n")).querySelector("code")!;
      expect(code.childElementCount).toBe(0);
      expect(code.textContent).toBe("return 1\n");
    }
    const large = "return 1\n".repeat(13_000);
    const code = renderToDom("```py\n" + large + "```").querySelector("code")!;
    expect(code.childElementCount).toBe(0);
    expect(code.textContent).toBe(large);
    expect(renderToDom("`return 1`").querySelector("code")?.childElementCount).toBe(0);
  });

  it("emits Mermaid diagram placeholders by default and respects mermaid: false", () => {
    const src = "```mermaid\ngraph TD\n  A --> B\n```\n\n```js\nconst x = 1;\n```";
    const body = page(src);
    const diagram = body.querySelector<HTMLElement>(".rst-mermaid[data-rst-mermaid-id]")!;
    expect(diagram.dataset.mermaidState).toBe("pending");
    expect(diagram.dir).toBe("ltr");
    expect(diagram.querySelector("pre.rst-mermaid-fallback code")!.textContent).toBe("graph TD\n  A --> B");
    expect(body.querySelector("code.language-js .tok-keyword")!.textContent).toBe("const");

    expect(page("```MERMAID\ngraph LR\n  X --> Y\n```").querySelector(".rst-mermaid")).not.toBeNull();

    const disabled = page(src, { mermaid: false });
    expect(disabled.querySelector(".rst-mermaid")).toBeNull();
    expect(disabled.querySelector("code.language-mermaid")).not.toBeNull();

    const forged = page('<div class="rst-mermaid" data-rst-mermaid-id="fake:0" data-mermaid-state="pending">x</div>');
    expect(forged.querySelector("[data-rst-mermaid-id], [data-mermaid-state]")).toBeNull();
  });

  it("localizes the footnote label", () => {
    const label = (md: string, locale: "en" | "fa") => page(md, { locale }).querySelector("section h2")!.textContent;
    expect(label("متن[^1]\n\n[^1]: پانوشت", "fa")).toBe(fa["renderer.footnotes"]);
    expect(label("a[^1]\n\n[^1]: b", "en")).toBe(en["renderer.footnotes"]);
  });

  it("links a footnote to its text", () => {
    const body = page("a[^1]\n\n[^1]: b");
    const target = body.querySelector("sup a")!.getAttribute("href")!.slice(1);
    expect(body.querySelector(`[id="${target}"]`)!.textContent).toContain("b");
  });
});

describe("renderToDom components", () => {
  it("mounts with mount(), placing children into the slot (innermost first)", () => {
    const order: string[] = [];
    const destroy = vi.fn();
    const spec = (name: string): MdxComponentSpec => ({
      name,
      kind: "flow",
      hasChildren: true,
      mount(el, ctx) {
        order.push(name);
        const box = document.createElement("section");
        box.className = `rst-${name.toLowerCase()}`;
        box.dataset.dir = ctx.dir;
        const slot = document.createElement("div");
        slot.setAttribute("data-rst-slot", "children");
        box.append(slot);
        el.append(box);
        return { destroy };
      },
    });
    const frag = renderToDom("<Outer>\n<Inner>\nسلام\n</Inner>\n</Outer>", { components: [spec("Outer"), spec("Inner")] });
    const host = document.createElement("div");
    host.append(frag);
    expect(order).toEqual(["Inner", "Outer"]);
    const outer = host.querySelector('.rst-component[data-component="Outer"]')!;
    expect(outer.querySelector(".rst-outer > [data-rst-slot] > .rst-component[data-component=Inner] .rst-inner [data-rst-slot] p")?.textContent).toBe("سلام");
    expect(outer.querySelector(".rst-outer")!.getAttribute("data-dir")).toBe("rtl");
    expect(host.querySelector("[data-rst-ph]")).toBeNull();
  });

  it("uses render() returning an element (trusted) or a string (sanitized)", () => {
    const components: MdxComponentSpec[] = [
      {
        name: "Box",
        kind: "flow",
        hasChildren: true,
        render: (ctx) => {
          const el = document.createElement("aside");
          el.title = String(ctx.props.title);
          return el;
        },
      },
      { name: "Str", kind: "flow", hasChildren: true, render: () => `<div class="rst-str"><div data-rst-slot="children"></div></div><img src=x onerror="alert(1)">` },
    ];
    const host = document.createElement("div");
    host.append(renderToDom(`<Box title="t">\nداخل\n</Box>\n\n<Str>\nفرزند\n</Str>`, { components }));
    const box = host.querySelector('[data-component="Box"]')!;
    expect(box.querySelector("aside")!.title).toBe("t");
    expect(box.querySelector(":scope > p")?.textContent).toBe("داخل");
    const str = host.querySelector('[data-component="Str"]')!;
    expect(str.querySelector(".rst-str [data-rst-slot] p")?.textContent).toBe("فرزند");
    expect(str.querySelector("img")!.getAttribute("onerror")).toBeNull();
  });

  it("isolates failing components", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = document.createElement("div");
    host.append(renderToDom("<Bad>\nx\n</Bad>", { components: [{ name: "Bad", kind: "flow", hasChildren: true, render: () => { throw new Error("boom"); } }] }));
    expect(host.querySelector(".rst-component-error p")?.textContent).toBe("x");
    err.mockRestore();
  });

  it("resolves async preview URLs", async () => {
    const host = document.createElement("div");
    host.append(renderToDom("![a](id:42)", { resolveUrl: async (u) => `https://cdn.example/${u.slice(3)}.png` }));
    await new Promise((r) => setTimeout(r, 0));
    expect(host.querySelector("img")!.getAttribute("src")).toBe("https://cdn.example/42.png");
  });
});

describe("css", () => {
  it("is layered, scoped and bundles KaTeX with package-local fonts", () => {
    expect(rendererCss.startsWith("@layer raasta {")).toBe(true);
    expect(rendererCss).toContain(".rst-content");
    expect(rendererCss).toMatch(/url\([^)]*\/assets\/katex-fonts\/KaTeX_Main-Regular\.woff2\)/);
    expect(rendererCss).not.toContain("cdn.jsdelivr.net");
    expect(rendererCss).not.toMatch(/\.(?:woff|ttf)\)/);
    expect(katexCss(KATEX_FONTS_CDN)).toContain(`${KATEX_FONTS_CDN}/KaTeX_Main-Regular.woff2`);
    expect(katexCss(false)).not.toContain("@font-face");
    expect(rendererCss).not.toContain("__KATEX_FONTS__");
    expect(katexCss("/fonts/")).toContain("url(/fonts/KaTeX_AMS-Regular.woff2)");
    expect(rendererCss).not.toMatch(/@media[^{]*(width|height)/);
    expect(rendererCss).toContain("@media (prefers-reduced-motion: no-preference)");
    // Editorial spacing (top > bottom) and Mermaid styles
    expect(rendererCss).toContain(`margin-block: ${blockSpacing("2.1em", "0.9em")}`);
    expect(rendererCss).toContain(`margin-block: ${blockSpacing("0.95em", "0.85em")}`);
    expect(rendererCss).toContain(`margin-block: ${blockSpacing("1.5em", "1.15em")}`);
    expect(rendererCss).toContain(".rst-mermaid");
    expect(rendererCss).toContain(".rst-mermaid-loading");
    expect(rendererCss).toContain(".rst-mermaid-error");
  });
});

it("renders without a locale like the editor's default locale", () => {
  const md = "123\n\na[^1]\n\n[^1]: b";
  expect(renderToHtml(md, { wrapper: false })).toBe(renderToHtml(md, { wrapper: false, locale: DEFAULT_LOCALE }));
});

it("exposes the document language and fallback direction independently of the UI locale", () => {
  const html = renderToHtml("123", { locale: "fa", contentLanguage: "de-AT" });
  const wrapper = new DOMParser().parseFromString(html, "text/html").querySelector(".rst-content")!;
  expect(wrapper.getAttribute("lang")).toBe("de-AT");
  expect(wrapper.getAttribute("dir")).toBe("ltr");
});

describe("symbols attached to a word of the other direction", () => {
  const wrapped = (md: string) => {
    const html = new DOMParser().parseFromString(renderToHtml(md), "text/html");
    return [...html.querySelectorAll("[class^=rst-attached]")].map((el) => `${el.className.slice(13)} ${el.textContent}`);
  };

  it("wraps them without changing the text", () => {
    const md = "سلام دوستان عزیز، \\<div و *.divar.cloud و **C++** خیلی خوب است";
    expect(wrapped(md)).toEqual(["ltr <", "ltr *.", "ltr ++"]);
    expect(new DOMParser().parseFromString(renderToHtml(md), "text/html").body.textContent!.trim()).toBe(
      "سلام دوستان عزیز، <div و *.divar.cloud و C++ خیلی خوب است",
    );
    expect(wrapped("- سلام C++\n  - here is the #سلام tag in a longer English sentence")).toEqual(["ltr ++", "rtl #"]);
  });

  it("leaves brackets, punctuation, code and links alone", () => {
    expect(wrapped("سلام (React) و foo() و React. و `x`/y و [متن](/a)/y و C`++`")).toEqual([]);
    expect(wrapped("سلام [C++ خوب](/a)")).toEqual(["ltr ++"]);
  });

  it("wraps once when the same tree is rendered again", () => {
    const tree = toHast("سلام C++");
    const before = JSON.stringify(tree);
    wrapAttachedSymbols(tree);
    expect(JSON.stringify(tree)).toBe(before);
  });
});

it("allows a static renderer to handle registered components inside out after sanitization", () => {
  const render = vi.fn(() => "fallback");
  const components: MdxComponentSpec[] = [
    { name: "Panel", kind: "flow", hasChildren: true, render },
    { name: "Chip", kind: "text", hasChildren: false, render },
  ];
  const input = '<Panel>\n\nText <Chip label="OK" />\n\n<script>bad()</script>\n\n</Panel>\n\n<Missing />\n\n<div data-component="Panel">Other</div>';
  const handled: string[] = [];
  const tree = toHast(input, { components }, (node, spec, props) => {
    handled.push(spec.name);
    expect(JSON.stringify(node)).not.toContain("bad()");
    if (spec.name === "Chip") expect(props.label).toBe("OK");
    return true;
  });
  expect(handled).toEqual(["Chip", "Panel"]);
  expect(render).not.toHaveBeenCalled();
  expect(JSON.stringify(tree)).toContain("Text");
  toHast(input, { components }, () => false);
  expect(render).toHaveBeenCalledTimes(2);
});
