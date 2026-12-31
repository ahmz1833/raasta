import { describe, expect, it } from "vitest";
import { createPipeline, detectLineDirection, resolveOptions } from "./index.js";

describe("phase-0 smoke", () => {
  it("parses and serializes MDX", () => {
    const p = createPipeline();
    const src = "# سلام\n\nمتن **پررنگ** و `code`.\n\n<Note type=\"info\">\n  محتوا\n</Note>\n\n$$\nx^2\n$$\n";
    const r = p.parse(src);
    expect(r.ok).toBe(true);
    expect(p.serialize(r.tree!)).toContain("**پررنگ**");
  });
  it("reports syntax errors", () => {
    const r = createPipeline().parse("<Note>\n\nunclosed");
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]?.code).toBe("mdx-syntax");
  });
  it("detects line direction past markdown prefixes and islands", () => {
    expect(detectLineDirection("# سلام")).toBe("rtl");
    expect(detectLineDirection("- `npm i` را اجرا کنید")).toBe("rtl");
    expect(detectLineDirection("> **Hello** دنیای فارسی")).toBe("rtl");
    expect(detectLineDirection("https://x.com فارسی")).toBe("rtl");
  });
  it("resolves presets", () => {
    const o = resolveOptions({ preset: "compact" });
    expect(o.features.modes).toEqual(["wysiwyg"]);
    expect(o.chrome.modeSwitcher).toBe(false);
    expect(Array.isArray(o.chrome.toolbar) && o.chrome.toolbar.includes("mode")).toBe(false);
  });
});
