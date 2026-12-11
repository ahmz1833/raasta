// @vitest-environment node
import { expect, it } from "vitest";
import { renderToHtml } from "./index.js";

it("renders without a DOM", () => {
  expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
  const html = renderToHtml("# سلام\n\n$x^2$ و <Card title=\"a\" />", {
    components: [{ name: "Card", kind: "flow", hasChildren: false, render: (c) => `<b>${String(c.props.title)}</b>` }],
  });
  expect(html).toContain('<h1 dir="rtl">سلام</h1>');
  expect(html).toContain("katex");
  expect(html).toContain('<span class="rst-component" data-component="Card"');
});
