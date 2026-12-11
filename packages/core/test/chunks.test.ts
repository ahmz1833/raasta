import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { mathFromMarkdown } from "mdast-util-math";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";
import { mdxjs } from "micromark-extension-mdxjs";
import { frontmatter } from "micromark-extension-frontmatter";
import { describe, expect, it } from "vitest";
import { chunkStarts } from "../src/pipeline/chunks.js";
import { createPipeline } from "../src/index.js";

const opts = {
  extensions: [frontmatter(["yaml"]), gfm(), math(), mdxjs()],
  mdastExtensions: [frontmatterFromMarkdown(["yaml"]), ...gfmFromMarkdown(), mathFromMarkdown(), ...mdxFromMarkdown()],
};

const section = (n: number) =>
  [
    `## بخش ${n}`,
    "",
    `متن **${n}** با {/* c */} و <Badge n={${n}}>x</Badge> و $x$.`,
    "",
    "```js",
    "",
    "## not a heading",
    "",
    "```",
    "",
    "$$",
    "",
    "a",
    "",
    "$$",
    "",
    "<Callout type=\"info\">",
    "",
    "## heading inside a component",
    "",
    "</Callout>",
    "",
    "پاراگراف پایانی.",
    "",
  ].join("\n");

function doc(bytes: number): string {
  let out = "---\ntitle: x\n\n# yaml comment\n---\n\n";
  for (let n = 0; out.length < bytes; n++) out += section(n);
  return out;
}

describe("chunked parsing", () => {
  const source = doc(120_000);

  it("splits large documents only at safe boundaries", () => {
    const starts = chunkStarts(source, true);
    expect(starts.length).toBeGreaterThan(2);
    for (const s of starts) {
      expect(source.slice(s, s + 6)).toMatch(/^(## بخ|پاراگ)/);
      expect(source[s - 1]).toBe("\n");
    }
  });

  it("yields the same tree (with positions and estree) as a whole-document parse", () => {
    const whole = fromMarkdown(source, opts);
    const chunked = createPipeline({ callouts: false }).parse(source).tree;
    expect(JSON.parse(JSON.stringify(chunked))).toEqual(JSON.parse(JSON.stringify(whole)));
  });

  it("does not chunk documents with definitions or small documents", () => {
    expect(chunkStarts(source + "\n[ref]: https://x.com\n", true)).toEqual([]);
    expect(chunkStarts(section(1), true)).toEqual([]);
  });

  it("falls back to a whole parse when a component spans chunks", () => {
    const wrapped = `<Callout type="info">\n\n${source.replace(/^---[\s\S]*?---\n\n/, "")}\n</Callout>\n`;
    const r = createPipeline().parse(wrapped);
    expect(r.tree).not.toBeNull();
    expect(r.tree!.children).toHaveLength(1);
    expect(r.tree!.children[0]!.type).toBe("mdxJsxFlowElement");
  });

  it("reports syntax errors at whole-document positions", () => {
    const broken = source + "\n## tail\n\nbad {a b c} here\n";
    const r = createPipeline().parse(broken);
    expect(r.tree).toBeNull();
    const d = r.diagnostics[0]!;
    expect(d.line).toBe(broken.slice(0, d.from).split("\n").length);
    expect(d.from).toBeGreaterThan(broken.lastIndexOf("bad {"));
  });
});
