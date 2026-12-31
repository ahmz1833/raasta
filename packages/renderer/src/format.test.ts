import { describe, expect, it } from "vitest";
import { renderToHtml } from "./index.js";

describe("format: md", () => {
  it("treats raw HTML through the sanitizer and has no JSX / expressions", () => {
    const src = 'سلام {نه‌عبارت} <b onclick="x()">پررنگ</b>\n\n<Note>متن</Note>\n\n<script>alert(1)</script>\n';
    const html = renderToHtml(src, { format: "md" });
    expect(html).toContain("{نه‌عبارت}");
    expect(html).toMatch(/<b\b[^>]*>پررنگ<\/b>/);
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("rst-component");
  });

  it("mdx format parses the same braces as an expression (dropped in render target)", () => {
    expect(renderToHtml("الف {x} ب", { format: "mdx", pipeline: { allowExpressions: true } })).not.toContain("{x}");
  });
});
