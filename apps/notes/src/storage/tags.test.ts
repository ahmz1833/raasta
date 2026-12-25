import { persian } from "../../fixtures/persian";
import { expect, test } from "vitest";
import { editTag, readTags } from "./tags";
test("edits block tags without rewriting other metadata or body", () => {
  const input = `---\ntitle: "Hi" # keep\ntags:\n  - hello\n  - ${persian.world}\nauthor: me\n---\n\nBody`;
  const changed = editTag(input, "#Daily", true);
  expect(readTags(changed)).toEqual(["hello", persian.world, "daily"]);
  expect(changed).toContain('title: "Hi" # keep');
  expect(changed).toContain("author: me\n---\n\nBody");
  expect(readTags(editTag(changed, "hello", false))).toEqual([persian.world, "daily"]);
});
test("new frontmatter, inline tags and malformed YAML", () => {
  expect(readTags(editTag("Body", "One", true))).toEqual(["one"]);
  expect(readTags(editTag("---\ntags: [A, B]\n---\n", "b", false))).toEqual(["a"]);
  expect(() => editTag("---\ninvalid: [\n---\nbody", "a", true)).toThrow();
});
