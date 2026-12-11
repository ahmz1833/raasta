import { describe, expect, it } from "vitest";
import { normalizeMarkdownSource } from "../src/index.js";
import { pipeline } from "./helpers.js";

const block = [
  "## بخش {n}",
  "",
  "این یک پاراگراف **فارسی** با *تأکید* و `کد` و [پیوند](https://example.com/{n}) است، که «نقل‌قول» و $x^2$ دارد؛ آیا درست است؟",
  "",
  "- مورد اول با ZWNJ: کتاب‌ها و می‌روم",
  "- [ ] کار شمارهٔ {n}",
  "",
  "> [!note] یادداشت {n}",
  "> متن یادداشت.",
  "",
  "| ستون | column |",
  "| ---- | ------ |",
  "| متن  | text   |",
  "",
  '<Callout type="info" count={{n}}>',
  "  محتوای کامپوننت",
  "</Callout>",
  "",
  "```ts",
  "const a = {n}; // توضیح",
  "```",
  "",
].join("\n");

function bigDocument(bytes: number): string {
  const parts: string[] = [];
  let size = 0;
  for (let n = 0; size < bytes; n++) {
    const b = block.replaceAll("{n}", String(n));
    parts.push(b);
    size += new TextEncoder().encode(b).length;
  }
  return parts.join("\n");
}

// Wall-clock budgets only hold on an idle machine; CI and parallel runs get a 4x margin.
const SCALE = process.env.RAASTA_PERF_STRICT ? 1 : 4;

describe("performance sanity", () => {
  const doc = bigDocument(500 * 1024);

  it("parses ~500KB of Persian MDX well under the budget", () => {
    pipeline.parse(doc.slice(0, 20_000)); // warm up JIT
    const t0 = performance.now();
    const r = pipeline.parse(doc);
    const elapsed = performance.now() - t0;
    expect(r.tree).not.toBeNull();
    // Target is <1s on a dev machine; the threshold is generous for loaded CI runners.
    expect(elapsed).toBeLessThan(3000 * SCALE);
  });

  it("serializes and normalizes the same document in reasonable time", () => {
    const tree = pipeline.parse(doc).tree!;
    let t0 = performance.now();
    const out = pipeline.serialize(tree);
    expect(performance.now() - t0).toBeLessThan(5000 * SCALE);
    expect(out.length).toBeGreaterThan(doc.length * 0.9);
    t0 = performance.now();
    normalizeMarkdownSource(doc, pipeline);
    expect(performance.now() - t0).toBeLessThan(5000 * SCALE);
  });
});
