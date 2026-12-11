import { fixtures as fixtureMeta, type FixtureMeta } from "../../../fixtures/index";

const raw = import.meta.glob<string>(["../../../fixtures/*.mdx", "../../../fixtures/*.md"], { query: "?raw", import: "default", eager: true });

const formatOf = (path: string): FixtureMeta["format"] => (path.endsWith(".mdx") ? "mdx" : "md");
const idOf = (path: string) => path.replace(/^.*\/([^/]+)\.mdx?$/, "$1");

/** Fixture id → source text, keyed by file name without extension (`.md` and `.mdx`). */
export const fixtureSources: Record<string, string> = Object.fromEntries(Object.entries(raw).map(([path, text]) => [idOf(path), text]));

const diskFormats: Record<string, FixtureMeta["format"]> = Object.fromEntries(Object.keys(raw).map((path) => [idOf(path), formatOf(path)]));

/** Metadata for every fixture on disk; files missing from the index still show up untagged. */
export const fixtureList: FixtureMeta[] = [
  ...fixtureMeta.filter((m) => m.id in fixtureSources),
  ...Object.keys(fixtureSources)
    .filter((id) => !fixtureMeta.some((m) => m.id === id))
    .sort()
    .map((id) => ({ id, title: id, description: "", tags: [], expectsErrors: false, format: diskFormats[id] ?? "mdx" })),
];

export function fixtureFormat(id: string): FixtureMeta["format"] | undefined {
  return fixtureList.find((f) => f.id === id)?.format ?? diskFormats[id];
}

export type { FixtureMeta };
