import { createPipeline } from "@raasta/core";
import { describe, expect, it } from "vitest";
import { normalizePaste } from "../src/paste.js";
import { env, mkState } from "./helpers.js";

const pipeline = createPipeline();
const arabic = "كتاب علي"; // Arabic kaf and yeh

function paste(doc: string, features = {}) {
  const s = mkState(doc);
  return normalizePaste(s, s.selection.main.from, arabic, { features: env(features).features, pipeline });
}

describe("paste normalization", () => {
  it("normalizes Arabic letters in prose", () => {
    expect(paste("متن ‸")).toBe("کتاب علی");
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
