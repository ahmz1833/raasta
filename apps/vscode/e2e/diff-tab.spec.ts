import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { commit, compare, git, marks } from "./diffs.js";
import { expect, test, type EditorView, type Workbench } from "./harness.js";

const EDITORS = ["raasta.preview", "raasta.editor"] as const;
/** Diffs open in Raasta Preview at once. */
const DEFAULT_PREVIEW = { "workbench.diffEditorAssociations": { "*.md": "raasta.preview" } };

/** Both halves of the diff in the active tab. */
async function halves(bench: Workbench): Promise<{ original: EditorView; modified: EditorView }> {
  const half = async (group: number, side: string) => {
    let view!: EditorView;
    await expect(async () => {
      view = await bench.view(group);
      await expect(view.root).toHaveAttribute("data-side", side, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    return view;
  };
  return { original: await half(1, "original"), modified: await half(2, "modified") };
}

/** The diff in the active tab stays two previews without marks, as nothing says which side is old. */
async function expectPlain(bench: Workbench, left: string, right: string): Promise<void> {
  const check = () =>
    expect(async () => {
      const views = [await bench.view(1), await bench.view(2)];
      for (const view of views) await expect(view.root).toHaveClass("raasta-preview", { timeout: 500 });
      expect(await Promise.all(views.map((view) => view.root.innerText()))).toEqual([left, right]);
    }).toPass({ timeout: 10_000 });
  await check();
  await bench.page.waitForTimeout(500);
  await check();
}

/** Open the changes of a file as a click in Source Control does. */
async function openChange(bench: Workbench, file: string): Promise<void> {
  await expect(async () => {
    await bench.host(async (vscode, path) => {
      await vscode.extensions.getExtension("vscode.git")!.activate();
      await vscode.commands.executeCommand("git.openChange", vscode.Uri.file(path));
    }, bench.path(file));
    expect(await bench.tabCount()).toBe(1);
  }).toPass({ timeout: 15_000 });
}

const rowTops = (view: EditorView) =>
  view.frame.locator(".rst-diff-row").evaluateAll((rows) => rows.map((r) => Math.round(r.getBoundingClientRect().top)));
const scrollTop = (view: EditorView) => view.frame.locator(".rst-diff").evaluate((el) => Math.round(el.scrollTop));

for (const editor of EDITORS)
  // In a window that has just loaded, the diff is what starts the extension.
  test(`a Git diff reopened in ${editor} marks what changed on each side`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { "a.md": "نسخهٔ قدیمی است\n\nsame\n" }, before: commit, restart: true });
    bench.write("a.md", "نسخهٔ جدید است\n\nsame\n\nmore\n");
    await openChange(bench, "a.md");
    await expect.poll(() => bench.tab()).toBe("text diff");
    await bench.command("reopenActiveEditorWith", editor);

    const { original, modified } = await halves(bench);
    await expect.poll(() => marks(original, "removed")).toEqual(["قدیمی"]);
    await expect.poll(() => marks(modified, "added")).toEqual(["جدید", "more"]);
    await expect(original.frame.getByText("جدید")).toBeHidden();
    await expect(modified.frame.getByText("قدیمی")).toBeHidden();

    await bench.edit("a.md", 2, 0, "not the ");
    await expect.poll(() => marks(modified, "added")).toEqual(["جدید", "not the ", "more"]);
    const isDirty = () => bench.host((vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.isDirty);
    await expect.poll(isDirty).toBe(true);
  });

test("Git diffs that open in Raasta Preview at once mark their changes", async ({ openFolder }) => {
  const bench = await openFolder({
    files: { "a.md": "one\n", "b.md": "three\n" },
    settings: DEFAULT_PREVIEW,
    before: commit,
    // The diff is what starts the extension.
    restart: true,
  });
  bench.write("a.md", "two\n");
  bench.write("b.md", "four\n");
  const shows = (removed: string, added: string) =>
    expect(async () => {
      const { original, modified } = await halves(bench);
      expect([await marks(original, "removed"), await marks(modified, "added")]).toEqual([[removed], [added]]);
    }).toPass({ timeout: 25_000 });

  await openChange(bench, "a.md");
  test.skip((await bench.tab()) === "text diff", "This VS Code has no such setting");
  await shows("one", "two");
  // In the same tab.
  await openChange(bench, "b.md");
  await shows("three", "four");
});

/** Open two versions of a file, or the file itself for an empty ref, as the Git extension does. */
const openVersions = (bench: Workbench, versions: Array<{ file: string; ref: string }>, title?: string) =>
  bench.host(
    async (vscode, versions, title) => {
      const git = (await vscode.extensions.getExtension("vscode.git")!.activate()).getAPI(1);
      const uris = versions.map(({ path, ref }) =>
        ref ? git.toGitUri(vscode.Uri.file(path), ref) : vscode.Uri.file(path),
      );
      await vscode.commands.executeCommand("vscode.diff", ...uris, title);
    },
    versions.map(({ file, ref }) => ({ path: bench.path(file), ref })),
    title,
  );

for (const [what, from, to, title, removed, added] of [
  ["two commits, by their title", "first", "second", "a.md ({0}) ↔ a.md ({1})", "one", "two"],
  ["a newer and an older commit, by their title", "second", "first", "a.md ({0}) ↔ a.md ({1})", "two", "one"],
  ["two commits, by their history", "first", "second", undefined, "one", "two"],
  ["the file and an older commit", "", "first", "a.md (Working Tree) ↔ a.md ({1})", "three", "one"],
  ["a commit and the renamed file", "first", "renamed", "b.md (Working Tree)", "one", "four"],
] as const)
  test(`Raasta Preview as the default marks the changes between ${what}`, async ({ openFolder }) => {
    const hashes: Record<string, string> = {};
    const bench = await openFolder({
      files: { "a.md": "one\n", "b.md": "four\n" },
      settings: DEFAULT_PREVIEW,
      before: (dir) => {
        const head = () => git(dir, "rev-parse", "HEAD").toString().trim();
        commit(dir);
        hashes.first = head();
        writeFileSync(join(dir, "a.md"), "two\n");
        git(dir, "commit", "-qam", "y");
        hashes.second = head();
        writeFileSync(join(dir, "a.md"), "three\n");
      },
    });
    const version = (name: string) => ({ file: name === "renamed" ? "b.md" : "a.md", ref: hashes[name] ?? "" });
    const short = title?.replace(/\{(\d)\}/g, (_, i: string) => version([from, to][Number(i)]!).ref.slice(0, 7));
    await expect(async () => {
      await openVersions(bench, [version(from), version(to)], short);
      expect(await bench.tabCount()).toBe(1);
    }).toPass({ timeout: 15_000 });
    const { original, modified } = await halves(bench);
    await expect.poll(() => marks(original, "removed")).toEqual([removed]);
    await expect.poll(() => marks(modified, "added")).toEqual([added]);
  });

for (const [a, b] of [
  ["a.md", "b.md"],
  // Both ways, the title is "a.md ↔ a.md".
  ["x/a.md", "y/a.md"],
] as const)
  test(`the sides follow the text diff of ${a} and ${b}, and the next diff doesn't`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { [a]: "first\n", [b]: "second\n" }, settings: DEFAULT_PREVIEW });
    const reopened = async (removed: string, added: string) => {
      await bench.command("reopenActiveEditorWith", "default");
      await expect.poll(() => bench.tab()).toBe("text diff");
      await bench.command("reopenActiveEditorWith", "raasta.preview");
      const { original, modified } = await halves(bench);
      await expect.poll(() => marks(original, "removed")).toEqual([removed]);
      await expect.poll(() => marks(modified, "added")).toEqual([added]);
    };
    await compare(bench, a, b);
    await reopened("first", "second");
    await bench.command("reopenActiveEditorWith", "default");
    await expect.poll(() => bench.tab()).toBe("text diff");
    await bench.command("workbench.action.closeAllEditors");

    await compare(bench, b, a);
    if (a === "a.md") {
      const { original, modified } = await halves(bench);
      await expect.poll(() => marks(original, "removed")).toEqual(["second"]);
      await expect.poll(() => marks(modified, "added")).toEqual(["first"]);
    } else await expectPlain(bench, "second", "first");
    await reopened("second", "first");
  });

test("a proposal for a file is not shown as its old version", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "current\n" }, settings: DEFAULT_PREVIEW });
  await bench.host(async (vscode, path) => {
    vscode.workspace.registerTextDocumentContentProvider("proposal", {
      provideTextDocumentContent: () => "proposed\n",
    });
    const sides = [vscode.Uri.file(path), vscode.Uri.parse("proposal:/a.md")];
    await vscode.commands.executeCommand("vscode.diff", ...sides, "Proposed changes to a.md");
  }, bench.path("a.md"));
  await expectPlain(bench, "current", "proposed");
});

test("rows line up, and both halves scroll together", async ({ openFolder }) => {
  const text = (extra: string) =>
    Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${"has some text ".repeat(9)}${i % 10 ? "" : extra}\n`).join(
      "\n",
    );
  const bench = await openFolder({
    files: { "a.md": text(""), "b.md": text("and then even more of it ".repeat(4)) },
  });
  await compare(bench, "a.md", "b.md");
  await bench.command("reopenActiveEditorWith", "raasta.preview");
  const { original, modified } = await halves(bench);
  await expect(original.frame.locator(".rst-diff-row")).toHaveCount(40);
  await expect(async () => expect(await rowTops(original)).toEqual(await rowTops(modified))).toPass({ timeout: 5000 });

  for (const [from, to, top] of [
    [modified, original, 600],
    [original, modified, 250],
  ] as const) {
    await from.frame.locator(".rst-diff").evaluate((el, top) => el.scrollTo(0, top), top);
    await expect.poll(() => scrollTop(to)).toBe(top);
    expect(await scrollTop(from)).toBe(top);
  }
  await modified.frame.getByRole("button", { name: "Next change" }).click();
  await expect.poll(async () => (await scrollTop(original)) - (await scrollTop(modified))).toBe(0);
});

test("changes that only the source shows lead to the text diff", async ({ openFolder }) => {
  const files = { "a.md": "---\na: 1\n---\n\nx\n", "b.md": "---\na: 2\n---\n\nx\n" };
  const bench = await openFolder({ files, settings: DEFAULT_PREVIEW });
  await compare(bench, "a.md", "b.md");
  await bench.command("reopenActiveEditorWith", "raasta.preview");
  const { modified } = await halves(bench);
  await modified.frame.getByRole("button", { name: "1 only in the source" }).click();
  await expect.poll(() => bench.tab()).toBe("text diff");
});

test("two versions of a file in tabs of their own stay as they are", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one\n" }, before: commit });
  bench.write("a.md", "two\n");
  await openChange(bench, "a.md");
  await bench.host(async (vscode) => {
    const { original, modified } = vscode.window.tabGroups.activeTabGroup.activeTab!.input as InstanceType<
      typeof vscode.TabInputTextDiff
    >;
    for (const uri of [original, modified])
      await vscode.commands.executeCommand("vscode.openWith", uri, "raasta.preview", { preview: false });
  });
  const view = await bench.view();
  await expect(view.root).toHaveClass("raasta-preview");
  await expect(view.frame.getByText("two")).toBeVisible();
  await bench.page.waitForTimeout(500);
  await expect(view.root).toHaveClass("raasta-preview");
});
