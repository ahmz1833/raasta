import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createPipeline } from "../src/index.js";
import { compactTree, pipeline, roundTrip } from "./helpers.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(here, "fixtures");
const repoFixtures = join(here, "../../../fixtures");

function mdxFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mdx") || f.endsWith(".md"))
    .sort()
    .map((f) => join(dir, f));
}

const canonical = mdxFiles(join(fixtureDir, "canonical"));
const lossy = mdxFiles(join(fixtureDir, "lossy"));
const broken = mdxFiles(join(fixtureDir, "broken"));
const markdown = mdxFiles(join(fixtureDir, "md"));
const mdPipeline = createPipeline({ format: "md" });

describe.each([
  ["canonical", canonical],
  ["lossy", lossy],
])("golden %s fixtures", (kind, files) => {
  it("has fixtures", () => expect(files.length).toBeGreaterThan(0));

  describe.each(files.map((f) => [basename(f), f]))("%s", (name, file) => {
    const source = readFileSync(file, "utf8");
    const parsed = pipeline.parse(source);

    it("parses to the snapshotted mdast", async () => {
      expect(parsed.tree).not.toBeNull();
      await expect(compactTree(parsed.tree)).toMatchFileSnapshot(`__snapshots__/golden/${kind}/${name}.mdast.json`);
    });

    it("serializes to the snapshotted output", async () => {
      await expect(pipeline.serialize(parsed.tree!)).toMatchFileSnapshot(`__snapshots__/golden/${kind}/${name}.out.mdx`);
    });

    it("is idempotent", () => {
      const once = roundTrip(source);
      expect(roundTrip(once)).toBe(once);
    });

    it("reports the snapshotted diagnostics", () => {
      expect(parsed.diagnostics).toMatchSnapshot();
    });

    if (kind === "canonical") {
      it("round-trips byte-identically", () => {
        expect(roundTrip(source)).toBe(source);
      });
    }
  });
});

describe("plain Markdown fixtures (format: md)", () => {
  it("has fixtures", () => expect(markdown.length).toBeGreaterThan(0));

  describe.each(markdown.map((f) => [basename(f), f]))("%s", (name, file) => {
    const source = readFileSync(file, "utf8");
    const parsed = mdPipeline.parse(source);

    it("parses without MDX syntax and matches snapshots", async () => {
      expect(parsed.ok).toBe(true);
      expect(parsed.diagnostics).toEqual([]);
      await expect(compactTree(parsed.tree)).toMatchFileSnapshot(`__snapshots__/golden/md/${name}.mdast.json`);
      await expect(mdPipeline.serialize(parsed.tree!)).toMatchFileSnapshot(`__snapshots__/golden/md/${name}.out.md`);
    });

    it("is idempotent", () => {
      const once = roundTrip(source, mdPipeline);
      expect(roundTrip(once, mdPipeline)).toBe(once);
    });

    it("keeps braces and < untouched", () => {
      const out = roundTrip(source, mdPipeline);
      expect(out).not.toContain("\\{");
      expect(out).not.toContain("\\<");
      expect(out).toContain("{آکولاد}");
      expect(out).toContain("a < b");
    });

    if (name.startsWith("canonical")) {
      it("round-trips byte-identically", () => expect(roundTrip(source, mdPipeline)).toBe(source));
    }
  });
});

describe("broken fixtures", () => {
  it.each(broken.map((f) => [basename(f), f]))("%s reports an mdx-syntax error with a position", (_name, file) => {
    const source = readFileSync(file, "utf8");
    const r = pipeline.parse(source);
    expect(r.tree).toBeNull();
    expect(r.ok).toBe(false);
    expect(r.diagnostics).toHaveLength(1);
    const d = r.diagnostics[0]!;
    expect(d.code).toBe("mdx-syntax");
    expect(d.from).toBeGreaterThanOrEqual(0);
    expect(d.to).toBeGreaterThan(d.from);
    expect(d.to).toBeLessThanOrEqual(source.length);
    expect(r.diagnostics).toMatchSnapshot();
  });
});

// Shared fixtures are owned by the QA track and may be empty or change, so
// only invariants are checked here (no snapshots).
describe("repo fixtures", () => {
  const files = mdxFiles(repoFixtures);
  if (files.length === 0) {
    it.skip("no repo-root fixtures yet", () => {});
    return;
  }
  it.each(files.map((f) => [basename(f), f]))("%s parses without throwing and serializes idempotently", (_n, file) => {
    const source = readFileSync(file, "utf8");
    const r = pipeline.parse(source);
    if (!r.tree) {
      expect(r.diagnostics.some((d) => d.code === "mdx-syntax")).toBe(true);
      return;
    }
    const once = pipeline.serialize(r.tree);
    const again = pipeline.parse(once);
    expect(again.tree).not.toBeNull();
    expect(pipeline.serialize(again.tree!)).toBe(once);
  });
});
