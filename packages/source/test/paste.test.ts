import { createPipeline } from "@raasta/core";
import { describe, expect, it } from "vitest";
import { normalizePaste } from "../src/paste.js";
import { env, mkState } from "./helpers.js";

const pipeline = createPipeline();
const arabic = "كتاب علي"; // Arabic kaf and yeh

function paste(doc: string, features = {}, text = arabic) {
  const s = mkState(doc, features);
  return normalizePaste(s, s.selection.main.from, text, { features: env({ normalizePersianOnPaste: true, ...features }).features, pipeline });
}

describe("paste normalization", () => {
  it("keeps keys defined elsewhere in the document and normalizes the surrounding prose", () => {
    const definition = "[عليكم]: https://example.org/";
    expect(paste(`${definition}\n\n‸`, {}, "[عليكم]")).toBeNull();
    expect(paste(`‸\n\n${definition}`, {}, "كتاب [عليكم][] [كتاب][عليكم]")).toBe("کتاب [عليكم][] [کتاب][عليكم]");
  });

  it("ignores definitions in code or replaced by the paste", () => {
    expect(paste("~~~\n[عليكم]: /url\n~~~\n\n‸", {}, "[عليكم]")).toBe("[علیکم]");
    expect(paste("‸[عليكم]: /url‸", {}, "[عليكم]")).toBe("[علیکم]");
  });

  it("normalizes Arabic letters in prose", () => {
    expect(paste("متن ‸")).toBe("کتاب علی");
  });
  it("protects the edges of a destination without protecting its human-readable label", () => {
    expect(paste("[label](https://example.org/‸)")).toBeNull();
    expect(paste("[label](‸relative/path)")).toBeNull();
    expect(paste("[label](‸)")).toBeNull();
    expect(paste("https://example.org/‸")).toBeNull();
    expect(paste("https://example.org/‸", { autolinks: false })).toBeNull();
    expect(paste("[la‸bel](https://example.org/)")).toBe("کتاب علی");
  });
  it("leaves text pasted into code, math, tags and front matter untouched", () => {
    expect(paste("```\n‸\n```")).toBeNull();
    expect(paste("a `x‸y` b")).toBeNull();
    expect(paste("a $x‸$ b")).toBeNull();
    expect(paste('<A b="‸" />')).toBeNull();
    expect(paste("---\nt: ‸\n---\n")).toBeNull();
    expect(paste("```\n‸")).toBeNull();
  });
  it("can be disabled", () => {
    expect(paste("‸", { normalizePersianOnPaste: false })).toBeNull();
  });
});
