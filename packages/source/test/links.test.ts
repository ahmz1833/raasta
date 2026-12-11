import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { markdownSupport } from "../src/language.js";
import { linkAt } from "../src/links.js";

const state = (doc: string) =>
  EditorState.create({ doc, extensions: [markdownSupport({ mdx: true, math: true, frontmatter: true } as never)] });

describe("linkAt", () => {
  it("finds the destination of a Markdown link from its text or URL", () => {
    const s = state("متن [پیوند](https://example.com/a) پایان");
    expect(linkAt(s, s.doc.toString().indexOf("پیوند") + 1)).toBe("https://example.com/a");
    expect(linkAt(s, s.doc.toString().indexOf("example"))).toBe("https://example.com/a");
  });
  it("finds bare URLs in Persian prose without trailing punctuation", () => {
    const s = state("ببینید https://raasta.dev/docs، سپس");
    expect(linkAt(s, s.doc.toString().indexOf("raasta"))).toBe("https://raasta.dev/docs");
  });
  it("returns null outside links", () => {
    const s = state("فقط متن");
    expect(linkAt(s, 2)).toBeNull();
  });
});
