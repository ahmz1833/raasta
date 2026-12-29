import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");

function run(t, body) {
  // Inside the repository, so that the spec resolves @playwright/test.
  const dir = mkdtempSync(join(root, "node_modules", ".flaky-reporter-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const summary = join(dir, "summary.md");
  const output = join(dir, "output");
  for (const file of [summary, output]) writeFileSync(file, "");
  writeFileSync(
    join(dir, "playwright.config.mjs"),
    `export default { retries: 1, reporter: [[${JSON.stringify(join(root, "scripts/flaky-reporter.mjs"))}]], projects: [{ name: "demo" }] };`,
  );
  writeFileSync(join(dir, "demo.spec.mjs"), `import { test } from "@playwright/test";\n${body}`);
  const result = spawnSync(process.execPath, [cli, "test", "-c", dir], {
    encoding: "utf8",
    env: {
      ...process.env,
      GITHUB_WORKSPACE: dir,
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_OUTPUT: output,
    },
  });
  return {
    status: result.status,
    stdout: result.stdout,
    summary: readFileSync(summary, "utf8"),
    output: readFileSync(output, "utf8"),
  };
}

test("reports a test that passes only on retry", (t) => {
  const result = run(
    t,
    `test.describe("group", () => {
      test("a | b: 100%", ({}, info) => { if (info.retry === 0) throw new Error("once"); });
    });`,
  );
  assert.equal(result.status, 0);
  assert.match(
    result.stdout,
    /^::warning file=demo\.spec\.mjs,line=3,title=Passed only on retry::\[demo\] group › a \| b: 100%25$/m,
  );
  assert.match(result.summary, /^\| \[demo\] group › a \\\| b: 100% \| `demo\.spec\.mjs:3` \|$/m);
  assert.equal(result.output, "flaky=true\n");
});

test("stays silent about tests that pass or keep failing", (t) => {
  const result = run(
    t,
    `test("passes", () => {});
    test("fails", () => { throw new Error("always"); });`,
  );
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /::warning/);
  assert.equal(result.summary, "");
  assert.equal(result.output, "");
});
