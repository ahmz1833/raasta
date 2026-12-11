import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createPipeline } from "../src/index.js";
import type { Nodes, Root } from "mdast";
import { compactTree, pipeline, registry, roundTrip } from "./helpers.js";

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
// only invariants are checked here (no snapshots). Format and error
// expectations come from `fixtures/index.ts` when present, else the extension.
interface RepoFixtureMeta {
  id: string;
  format?: "mdx" | "md";
  expectsErrors?: boolean;
}

async function loadRepoMeta(): Promise<Map<string, RepoFixtureMeta>> {
  const indexFile = join(repoFixtures, "index.ts");
  if (!existsSync(indexFile)) return new Map();
  try {
    const mod = (await import(/* @vite-ignore */ indexFile)) as { fixtures?: RepoFixtureMeta[] };
    return new Map((mod.fixtures ?? []).map((f) => [f.id, f]));
  } catch {
    return new Map();
  }
}

const repoMeta = await loadRepoMeta();
const pipelines = { mdx: pipeline, md: createPipeline({ format: "md", registry }) };

function taskItems(tree: Root | null): Array<boolean | null> {
  const out: Array<boolean | null> = [];
  const walk = (n: Nodes) => {
    if (n.type === "listItem") out.push(n.checked ?? null);
    if ("children" in n) for (const c of n.children as Nodes[]) walk(c);
  };
  if (tree) walk(tree);
  return out;
}

describe("repo fixtures", () => {
  const files = mdxFiles(repoFixtures);
  if (files.length === 0) {
    it.skip("no repo-root fixtures yet", () => {});
    return;
  }

  describe.each(files.map((f) => [basename(f), f]))("%s", (name, file) => {
    const id = name.replace(/\.mdx?$/, "");
    const meta = repoMeta.get(id);
    const format = meta?.format ?? (name.endsWith(".md") ? "md" : "mdx");
    const p = pipelines[format];
    const source = readFileSync(file, "utf8");
    const parsed = p.parse(source);

    it(`parses as ${format} without throwing and serializes idempotently`, () => {
      if (!parsed.tree) {
        expect(parsed.diagnostics.some((d) => d.code === "mdx-syntax")).toBe(true);
        return;
      }
      const once = p.serialize(parsed.tree);
      const again = p.parse(once);
      expect(again.tree).not.toBeNull();
      expect(p.serialize(again.tree!)).toBe(once);
    });

    if (!meta?.expectsErrors) {
      it("has no error diagnostics", () => {
        expect(parsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(parsed.ok).toBe(true);
      });
    }

    if (/^[ \t>]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\]/m.test(source)) {
      it("keeps task-list checkboxes through serialize(parse(x))", () => {
        const before = taskItems(parsed.tree);
        expect(before.some((c) => c !== null)).toBe(true);
        const out = p.serialize(parsed.tree!);
        expect(taskItems(p.parse(out).tree)).toEqual(before);
        const boxes = out.match(/^[ \t>]*(?:[-*+]|\d{1,9}[.)]) \[[ x]\]/gm) ?? [];
        expect(boxes.length).toBe(before.filter((c) => c !== null).length);
      });
    }
  });
});
