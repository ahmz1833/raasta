import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import { expect, test, type EditorView, type Workbench } from "./harness.js";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
  });
const commit = (dir: string) => {
  git(dir, "init", "-q");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "x");
};

async function changes(bench: Workbench, group = 1): Promise<EditorView> {
  await expect
    .poll(() => bench.host((vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.label))
    .toContain("(Changes)");
  const view = await bench.view(group);
  await expect(view.root).toHaveClass("raasta-diff");
  return view;
}
const marks = (view: EditorView, mark: string) =>
  view.frame.locator(`[data-rst-diff="${mark}"]`).evaluateAll((all) => all.map((el) => el.textContent));

const compare = (bench: Workbench, a: string, b: string) =>
  bench.host(
    async (vscode, a, b) =>
      void (await vscode.commands.executeCommand("vscode.diff", vscode.Uri.file(a), vscode.Uri.file(b))),
    bench.path(a),
    bench.path(b),
  );
const action = (bench: Workbench, label: string) => bench.page.locator(`.editor-actions [aria-label^="${label}"]`);

test("the button on a text diff shows it in Raasta, and another goes back", async ({ launch }) => {
  const bench = await launch({ files: { "a.md": "نسخهٔ قدیمی است\n", "b.md": "نسخهٔ جدید است\n" } });
  await compare(bench, "a.md", "b.md");
  await action(bench, "Show Changes in Raasta").click();
  const view = await changes(bench);
  expect([await marks(view, "removed"), await marks(view, "added")]).toEqual([["قدیمی"], ["جدید"]]);
  await expect(action(bench, "Open in Raasta")).toBeVisible();
  await action(bench, "Show Text Diff").click();
  await expect.poll(() => bench.tab()).toBe("text diff");
  const tabs = await bench.tabCount();
  await bench.command("raasta.showChanges");
  await changes(bench);
  expect(await bench.tabCount()).toBe(tabs);
});

test("a file is compared with its last commit, while it changes", async ({ launch }) => {
  const bench = await launch({ files: { "a.md": "one two three\n" }, before: commit });
  const editor = await bench.open("a.md");
  await editor.caret("two");
  await bench.page.keyboard.type("new ");
  // Right after typing, so the last word may still be on its way to the document.
  await bench.command("raasta.showChanges");
  const view = await changes(bench);
  await expect.poll(() => marks(view, "added")).toEqual(["new "]);
  await bench.edit("a.md", 0, 0, "zero ");
  await expect.poll(() => marks(view, "added")).toEqual(["zero ", "new "]);
  expect(await bench.document("a.md")).toMatchObject({ text: "zero one new two three\n", dirty: true });
});

test("changes on disk and commits show while no editor has the file open", async ({ launch }) => {
  const bench = await launch({ files: { "a.md": "one\n" }, before: commit });
  await expect(async () => {
    await bench.host(
      async (vscode, path) => void (await vscode.commands.executeCommand("raasta.showChanges", vscode.Uri.file(path))),
      bench.path("a.md"),
    );
    expect(await bench.tabCount()).toBe(1);
  }).toPass({ timeout: 15_000 });
  const view = await changes(bench);
  await expect(view.frame.locator(".rst-diff-empty")).toBeVisible();
  bench.write("a.md", "one two\n");
  await expect.poll(() => marks(view, "added"), { timeout: 15_000 }).toEqual([" two"]);
  git(bench.path("."), "commit", "-qam", "y");
  await expect(view.frame.locator(".rst-diff-empty")).toBeVisible({ timeout: 15_000 });
});

test("files without an earlier version are explained", async ({ launch }) => {
  const bench = await launch({
    files: { "a.md": "a\n" },
    before: (dir) => {
      commit(dir);
      execFileSync("sh", ["-c", "echo new > b.md"], { cwd: dir });
    },
  });
  await bench.open("b.md");
  await expect(async () => {
    await bench.command("raasta.showChanges");
    await expect(
      bench.page.locator(".notification-list-item-message", { hasText: "not in the last commit" }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  expect(await bench.tabCount()).toBe(1);
});

test("the layout is saved, keys visit the changes, and hidden ones lead to the text diff", async ({ launch }) => {
  const text = (n: number) => `---\na: ${n}\n---\n\nfirst ${n}\n\n${"same\n\n".repeat(9)}last ${n}\n`;
  const bench = await launch({ files: { "a.md": text(1), "b.md": text(2) } });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);
  const count = view.frame.locator(".rst-diff-count");
  await expect(count).toHaveText("2 changes");
  await view.frame.locator(".rst-diff").click({ position: { x: 300, y: 200 } });
  await bench.page.keyboard.press("Alt+F5");
  await bench.page.keyboard.press("Alt+F5");
  await expect(count).toHaveText("Change 2 of 2");
  await bench.page.keyboard.press("Shift+Alt+F5");
  await expect(count).toHaveText("Change 1 of 2");
  await view.frame.getByRole("button", { name: "Side by side" }).click();
  await expect(view.frame.locator(".rst-diff")).toHaveAttribute("data-layout", "split");
  await expect
    .poll(() => bench.host((vscode) => vscode.workspace.getConfiguration("raasta").get("diffLayout")))
    .toBe("split");
  await view.frame.getByRole("button", { name: "1 only in the source" }).click();
  await expect.poll(() => bench.tab()).toBe("text diff");
});

test("the tab comes back after a reload", async ({ launch }) => {
  const bench = await launch({ files: { "a.md": "one\n", "b.md": "two\n" } });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  await changes(bench);
  await bench.page.waitForTimeout(500);
  await bench.command("workbench.action.reloadWindow").catch(() => {});
  await expect(async () => {
    const view = await bench.view();
    await expect(view.root).toHaveClass("raasta-diff", { timeout: 500 });
    expect(await marks(view, "added")).toEqual(["two"]);
  }).toPass({ timeout: 30_000 });
});

for (const [what, lose] of [
  ["file", (bench: Workbench) => rmSync(bench.path("a.md"))],
  ["repository", (bench: Workbench) => renameSync(bench.path(".git"), bench.path("moved"))],
] as const)
  test(`a restored tab says that its ${what} is gone`, async ({ launch }) => {
    const bench = await launch({ files: { "a.md": "one\n" }, before: commit });
    await bench.open("a.md");
    await bench.edit("a.md", 0, 3, " two");
    await bench.command("workbench.action.files.save");
    await expect(async () => {
      await bench.command("raasta.showChanges");
      expect(await bench.tabCount()).toBe(2);
    }).toPass({ timeout: 15_000 });
    await changes(bench);
    await bench.host(async (vscode) => {
      const [editor] = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => !t.isActive);
      await vscode.window.tabGroups.close(editor!);
    });
    await bench.page.waitForTimeout(500);
    lose(bench);
    await bench.command("workbench.action.reloadWindow").catch(() => {});
    await expect(async () => {
      const view = await bench.view();
      await expect(view.frame.locator(".raasta-notice")).toContainText("can't be compared", { timeout: 500 });
      await expect(view.frame.locator(".rst-diff")).toBeHidden({ timeout: 500 });
    }).toPass({ timeout: 30_000 });
  });

test("a comparison that cannot be shown is explained, and comes back once it can", async ({ launch }) => {
  const bench = await launch({ files: { "a.md": "one\n", "b.md": "two\n" } });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);
  bench.write("b.md", "long text\n\n".repeat(100_000));
  await expect(view.frame.locator(".raasta-notice")).toContainText("too large", { timeout: 15_000 });
  bench.write("b.md", "three\n");
  await expect.poll(() => marks(view, "added"), { timeout: 15_000 }).toEqual(["three"]);
  await expect(view.frame.locator(".raasta-notice")).toBeHidden();

  await compare(bench, "a.md", "missing.md");
  await bench.command("raasta.showChanges");
  await expect(
    bench.page.locator(".notification-list-item-message", { hasText: "missing.md can't be compared" }),
  ).toBeVisible();
});

test("Open in Raasta opens the file whose button was clicked", async ({ launch }) => {
  const bench = await launch({
    files: { "a.md": "one\n", "b.md": "two\n", "c.md": "three\n" },
    settings: { "workbench.editor.alwaysShowEditorActions": true },
  });
  const label = () => bench.host((vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.label);
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  await changes(bench);
  await bench.host(async (vscode, path) => {
    const beside = { viewColumn: vscode.ViewColumn.Two };
    await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(path), "default", beside);
    await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");
  }, bench.path("c.md"));
  await expect.poll(label).toContain("(Changes)");
  await action(bench, "Open in Raasta").last().click();
  await expect.poll(label).toBe("c.md");
  // It opened in the focused group, in front of the changes.
  await bench.command("workbench.action.openEditorAtIndex", 1);
  await expect.poll(label).toContain("(Changes)");
  await action(bench, "Open in Raasta").first().click();
  await expect.poll(label).toBe("b.md");
});

test("code in either version never runs, and the CSP holds", async ({ launch }) => {
  const evil = (n: number) =>
    `{(globalThis.ran = ${n})}\n\n<img src="x" onError="globalThis.ran = 2" />\n\n<script>globalThis.ran = 3</script>\n\n$x^${n}$\n\nEnd ${n}\n`;
  const bench = await launch({ files: { "a.mdx": evil(1), "b.mdx": evil(2) } });
  const refused: string[] = [];
  bench.page.on("console", (m) => void (/Content Security Policy/i.test(m.text()) && refused.push(m.text())));
  await compare(bench, "a.mdx", "b.mdx");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);
  await expect(view.frame.getByText("End")).toBeVisible();
  await bench.page.waitForTimeout(300);
  expect(await view.frame.evaluate(() => "ran" in window)).toBe(false);
  expect(refused).toEqual([]);
});
