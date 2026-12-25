import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bumpVersion, classify, prepare, targetsOf } from "./release.mjs";

test("SemVer resets lower components, including pre-1.0 features", () => {
  assert.equal(bumpVersion("0.2.9", "patch"), "0.2.10");
  assert.equal(bumpVersion("0.2.9", "minor"), "0.3.0");
  assert.equal(bumpVersion("0.2.9", "major"), "1.0.0");
  assert.throws(() => bumpVersion("1.2", "minor"));
  assert.throws(() => bumpVersion("0.2.1", "other"));
});

test("intent comes from conventional headers and breaking-change footers", () => {
  assert.equal(classify("fix(source): restore gutter"), "patch");
  assert.equal(classify("fix a bug with feature toggles"), "patch");
  assert.equal(classify("feat(core,editor): preview navigation"), "minor");
  assert.equal(classify("feat!: remove compatibility layer"), "major");
  assert.equal(classify("refactor(api): simplify", "BREAKING CHANGE: removed field"), "major");
  assert.equal(classify("chore: upgrade", "BREAKING-CHANGE: new peer requirements"), "major");
});

test("tag boundaries, empty reruns, PR merges, notes and synchronized manifests", () => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "raasta-versions-"));
  const git = (...args) => execFileSync("git", args, { stdio: "pipe" });
  const read = (path) => readFileSync(path, "utf8");
  try {
    process.chdir(dir);
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("config", "tag.gpgsign", "false");
    git("config", "core.hooksPath", "/dev/null");
    for (const name of ["one", "two"]) {
      mkdirSync(`packages/${name}`, { recursive: true });
      writeFileSync(`packages/${name}/package.json`, JSON.stringify({ name, version: "0.1.0" }));
    }
    writeFileSync("CHANGELOG.md", "# Changelog\n\n## Unreleased\n\nHighlights.\n");
    git("add", ".");
    git("commit", "-m", "feat: initial");
    assert.equal(prepare().version, "0.2.0");
    assert(!read("CHANGELOG.md").includes("v0.2.0"));
    git("tag", "v0.1.0");
    assert.equal(prepare(), null);
    git("commit", "--allow-empty", "-m", "fix: keep <script> as text");
    const patch = prepare();
    assert.equal(patch.version, "0.1.1");
    assert(!patch.notes.includes("initial"));
    assert(!patch.notes.includes("<script>"));
    assert.equal(prepare("major").version, "1.0.0");
    git("switch", "-c", "topic");
    git("commit", "--allow-empty", "-m", "implement a control");
    git("switch", "main");
    git("merge", "--no-ff", "topic", "-m", "Merge pull request #1 from topic", "-m", "feat: add an option");
    const plan = prepare("auto", true);
    assert.equal(plan.version, "0.2.0");
    for (const name of ["one", "two"])
      assert.equal(JSON.parse(read(`packages/${name}/package.json`)).version, plan.version);
    assert(read("CHANGELOG.md").includes("## [v0.2.0]"));
    assert(read("dist/release-notes.md").includes("Highlights."));
    assert.throws(() => prepare(), /does not match/);
    git("add", "packages", "CHANGELOG.md");
    git("commit", "-m", "chore(release): v0.2.0");
    git("tag", "v0.2.0");
    assert.equal(prepare(), null);
    git("commit", "--allow-empty", "-m", "fix: another patch");
    assert.equal(prepare("auto", true).version, "0.2.1");
    assert(!read("dist/release-notes.md").includes("Highlights."));
    assert(read("CHANGELOG.md").includes("## [v0.2.0]"));
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a commit can belong to one or more release targets", () => {
  assert.deepEqual(targetsOf("fix: a", ["packages/core/a.ts"]), ["library"]);
  assert.deepEqual(targetsOf("fix: a", ["apps/site/a.ts"]), ["library"]);
  assert.deepEqual(targetsOf("fix: a", []), ["library"]);
  assert.deepEqual(targetsOf("feat: a", ["apps/vscode/a.ts", "pnpm-lock.yaml"]), ["vscode"]);
  assert.deepEqual(targetsOf("ci(vscode): a", [".github/workflows/a.yml"]), ["vscode"]);
  assert.deepEqual(targetsOf("chore: a", ["pnpm-lock.yaml"]), ["library"]);
  assert.deepEqual(targetsOf("feat: a", ["apps/vscode/a.ts", "packages/core/a.ts"]), ["library", "vscode"]);
  // A library change must never go missing from the library's notes because of its title.
  assert.deepEqual(targetsOf("feat(vscode): a", ["packages/core/a.ts"]), ["library"]);
  assert.deepEqual(targetsOf("feat(notes): import Raasta Notes", ["apps/notes/package.json", "pnpm-lock.yaml"]), [
    "notes",
  ]);
  assert.deepEqual(targetsOf("fix: a", ["apps/notes/src/a.ts", "pnpm-workspace.yaml"]), ["notes"]);
  assert.deepEqual(targetsOf("ci(notes): a", [".github/workflows/ci.yml"]), ["notes"]);
  assert.deepEqual(targetsOf("feat(notes): a", ["apps/notes/src/a.ts", "packages/core/a.ts"]), ["library", "notes"]);
  assert.deepEqual(targetsOf("feat(notes): a", ["packages/core/a.ts"]), ["library"]);
  assert.deepEqual(targetsOf("fix: a", ["apps/notes/src/a.ts", "apps/vscode/a.ts"]), ["vscode", "notes"]);
});

test("Notes, the extension and the library release independently", () => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "raasta-versions-"));
  const git = (...args) => execFileSync("git", args, { stdio: "pipe" });
  const commit = (message, files) => {
    for (const [path, content] of Object.entries(files)) writeFileSync(path, content);
    git("add", ".");
    git("commit", "--allow-empty", "-qm", message);
  };
  const manifest = (name, version) => JSON.stringify({ name, version });
  try {
    process.chdir(dir);
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("config", "tag.gpgsign", "false");
    git("config", "core.hooksPath", "/dev/null");
    mkdirSync("packages/editor", { recursive: true });
    mkdirSync("apps/vscode", { recursive: true });
    mkdirSync("apps/notes", { recursive: true });
    mkdirSync(".github/workflows", { recursive: true });
    const log = "# Changelog\n\n## Unreleased\n";
    commit("feat: initial", { "packages/editor/package.json": manifest("editor", "1.0.0"), "CHANGELOG.md": log });
    git("tag", "v1.0.0");
    git("switch", "-qc", "notes-import");
    commit("feat(notes): import Raasta Notes", {
      "apps/notes/package.json": manifest("@raasta/notes", "0.1.0"),
      "apps/notes/CHANGELOG.md": `${log}\nFirst Notes version.\n`,
      "pnpm-lock.yaml": "notes",
    });
    commit("ci(notes): test the image", { ".github/workflows/ci.yml": "name: CI\n" });
    git("switch", "-q", "main");
    git(
      "merge",
      "-q",
      "--no-ff",
      "notes-import",
      "-m",
      "Merge pull request #1 from notes-import",
      "-m",
      "feat(notes): add Notes",
    );
    assert.equal(prepare(), null);
    assert.equal(prepare("patch", false, "notes").tag, "notes-v0.1.1");
    const firstNotes = prepare("auto", true, "notes");
    assert.equal(firstNotes.tag, "notes-v0.1.0");
    assert(firstNotes.notes.startsWith("First Notes version."));
    assert.match(firstNotes.notes, /import Raasta Notes/);
    assert.match(readFileSync("apps/notes/CHANGELOG.md", "utf8"), /## \[notes-v0\.1\.0\]/);
    assert.equal(readFileSync("CHANGELOG.md", "utf8"), log);
    assert.equal(JSON.parse(readFileSync("packages/editor/package.json", "utf8")).version, "1.0.0");
    commit("chore(release): notes-v0.1.0", {});
    git("tag", "notes-v0.1.0");
    assert.equal(prepare("auto", false, "notes"), null);
    assert.equal(prepare(), null);

    git("switch", "-qc", "topic");
    commit("feat(vscode): add the extension", {
      "apps/vscode/package.json": manifest("raasta", "0.1.0"),
      "apps/vscode/CHANGELOG.md": `${log}\nFirst version.\n`,
      "pnpm-lock.yaml": "1",
    });
    commit("fix: library bug", { "packages/editor/a.ts": "1" });
    git("switch", "-q", "main");
    git(
      "merge",
      "-q",
      "--no-ff",
      "topic",
      "-m",
      "Merge pull request #2 from topic",
      "-m",
      "feat(vscode): the extension",
    );
    const library = prepare();
    assert.equal(library.tag, "v1.0.1");
    assert(!library.notes.includes("extension"));
    assert(!library.notes.includes("Raasta Notes"));

    const first = prepare("auto", true, "vscode");
    assert.equal(first.tag, "vscode-v0.1.0");
    assert(first.notes.startsWith("First version."));
    assert(!first.notes.includes("Raasta Notes"));
    assert(readFileSync("apps/vscode/CHANGELOG.md", "utf8").includes("## [vscode-v0.1.0]"));
    assert.equal(readFileSync("CHANGELOG.md", "utf8"), log);
    commit("chore(release): vscode-v0.1.0", {});
    git("tag", "vscode-v0.1.0");
    assert.equal(prepare("auto", false, "vscode"), null);
    assert.equal(prepare().tag, "v1.0.1");

    commit("feat: library feature", { "packages/editor/a.ts": "2" });
    const update = prepare("auto", false, "vscode");
    assert.equal(update.tag, "vscode-v0.1.1");
    assert.match(update.notes, /bundled Raasta library/);
    const notesUpdate = prepare("auto", false, "notes");
    assert.equal(notesUpdate.tag, "notes-v0.1.1");
    assert.match(notesUpdate.notes, /bundled Raasta library/);
    assert(!notesUpdate.notes.includes("library feature"));
    assert.equal(prepare().tag, "v1.1.0");

    commit("feat(notes): add folders", { "apps/notes/folders.ts": "1" });
    const notesFeature = prepare("auto", true, "notes");
    assert.equal(notesFeature.tag, "notes-v0.2.0");
    assert.match(notesFeature.notes, /add folders/);
    assert.equal(JSON.parse(readFileSync("apps/notes/package.json", "utf8")).version, "0.2.0");
    assert(!prepare().notes.includes("add folders"));
    assert(!prepare("auto", false, "vscode").notes.includes("add folders"));
    assert.throws(() => prepare("auto", false, "other"), /Unknown release target/);
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
