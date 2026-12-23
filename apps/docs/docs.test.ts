import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { COMMAND_KEYS, DEFAULT_CHROME, DEFAULT_FEATURES, DEFAULT_LAYOUT, PRESETS } from "@raasta/core";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const api = globSync("api/*.md", { cwd: import.meta.dirname })
  .map((file) => read(file))
  .join("\n");

test.each(Object.entries({ ...DEFAULT_FEATURES, ...DEFAULT_CHROME, ...DEFAULT_LAYOUT }))(
  "option %s is documented with its default",
  (key, value) => {
    const row = read("config/options.md")
      .split("\n")
      .find((line) => line.startsWith(`| \`${key}\``));
    expect(row?.split("|")[2]).toContain(`\`${JSON.stringify(value).replaceAll(",", ", ")}\``);
  },
);

test.each(Object.keys(PRESETS))("preset %s is documented", (name) => {
  expect(read("config/presets.md")).toContain(`\`${name}\``);
});

test.each(Object.keys(COMMAND_KEYS))("command %s is documented", (name) => {
  expect(api).toContain(`\`${name}\``);
});

test.each(["core", "editor", "react", "renderer", "source", "wysiwyg"])("%s exports are documented", (name) => {
  const source = read(`../../packages/${name}/src/index.ts`).replace(/\/\*[\s\S]*?\*\//g, "");
  const lists = [...source.matchAll(/^export \{([^}]*)\}/gm)].flatMap((m) => m[1]!.split(","));
  const declared = [...source.matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]!);
  const names = [...lists.map((n) => n.trim()).filter((n) => n && !n.startsWith("type ")), ...declared];
  expect(names.filter((n) => !new RegExp(`\`<?${n}\\b`).test(api))).toEqual([]);
});
