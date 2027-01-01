import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import { commit, compare, git, marks } from "./diffs.js";
import { expect, test, type EditorView, type Workbench } from "./harness.js";

async function changes(bench: Workbench, group = 1): Promise<EditorView> {
  await expect
    .poll(() => bench.host((vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.label))
    .toContain("(Changes)");
  const view = await bench.view(group);
  await expect(view.root).toHaveClass("raasta-diff");
  return view;
}
const action = (bench: Workbench, label: string) => bench.page.locator(`.editor-actions [aria-label^="${label}"]`);

test("the button on a text diff shows it in Raasta, and another goes back", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "نسخهٔ قدیمی است\n", "b.md": "نسخهٔ جدید است\n" } });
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

test("a file is compared with its last commit, while it changes", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one two three\n" }, before: commit });
  const editor = await bench.open("a.md");
  await editor.caret("two");
  await bench.page.keyboard.type("new ");
  // Right after typing, so the last word may still be on its way to the document.
  await bench.command("raasta.showChanges");
  const view = await changes(bench);
  await expect.poll(() => marks(view, "added")).toEqual(["new "]);
  await bench.edit("a.md", 0, 0, "zero ");
  await expect.poll(() => marks(view, "added")).toEqual(["zero ", "new "]);
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: "zero one new two three\n", dirty: true });
});

test("changes on disk and commits show while no editor has the file open", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one\n" }, before: commit });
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

test("files without an earlier version are explained", async ({ openFolder }) => {
  const bench = await openFolder({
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

test("the layout is saved, keys visit the changes, and hidden ones lead to the text diff", async ({ openFolder }) => {
  const text = (n: number) => `---\na: ${n}\n---\n\nfirst ${n}\n\n${"same\n\n".repeat(9)}last ${n}\n`;
  const bench = await openFolder({ files: { "a.md": text(1), "b.md": text(2) } });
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

test("unchanged context settings, live updates, and expand/collapse all actions work", async ({ openFolder }) => {
  const middle = Array.from({ length: 24 }, (_, i) => `Unchanged block ${i + 1}`).join("\n\n");
  const doc = (n: number) => `First ${n}\n\n${middle}\n\nLast ${n}\n`;
  const bench = await openFolder({
    files: { "a.md": doc(1), "b.md": doc(2) },
    settings: { "raasta.diffContext": 2, "raasta.diffCollapseUnchanged": true },
  });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);

  const fold = view.frame.locator(".rst-diff-fold");
  const toggle = view.frame.locator(".rst-diff-fold-toggle");
  await expect(fold).toHaveCount(1);
  await expect(fold).toHaveText("20 unchanged blocks");
  await expect(toggle).toHaveText("Expand all");

  // Changing diffContext updates the open diff live without reopening.
  await bench.configure("raasta.diffContext", 1);
  await expect(fold).toHaveText("22 unchanged blocks");

  // Selecting the last change and expanding all keeps that change visible in the viewport.
  await view.frame.getByRole("button", { name: "Previous change" }).click();
  await expect(view.frame.locator(".rst-diff-count")).toHaveText("Change 2 of 2");
  await toggle.click();
  await expect(fold).toHaveCount(0);
  await expect(toggle).toHaveText("Collapse all");
  const currentInView = await view.frame.locator(".rst-diff").evaluate((dom) => {
    const active = dom.querySelector(".rst-content [data-current]")!.getBoundingClientRect();
    const bar = dom.querySelector(".rst-diff-bar")!.getBoundingClientRect();
    const box = dom.getBoundingClientRect();
    return active.top >= bar.bottom - 1 && active.bottom <= box.bottom + 1;
  });
  expect(currentInView).toBe(true);
  await toggle.click();
  await expect(fold).toHaveCount(1);

  // Command Palette commands also expand and collapse all unchanged sections.
  await bench.command("raasta.expandAllUnchanged");
  await expect(fold).toHaveCount(0);
  await bench.command("raasta.collapseAllUnchanged");
  await expect(fold).toHaveCount(1);

  // Disabling automatic collapse expands the open diff live.
  await bench.configure("raasta.diffCollapseUnchanged", false);
  await expect(fold).toHaveCount(0);
  await expect(toggle).toHaveText("Collapse all");
});

test("table changes navigate row by row, keep added row tint, and show overview markers", async ({ openFolder }) => {
  const rowsA = Array.from({ length: 30 }, (_, i) => `| Row ${i + 1} | Value ${i + 1} | Note ${i + 1} |`);
  const rowsB = [...rowsA];
  rowsB[1] = "| Row 2 | Updated 2 | Note 2 |";
  rowsB[27] = "| Row 28 | Updated 28 | Note 28 |";
  rowsB.splice(11, 1); // Row 12 removed (12th unified tbody row = even)
  rowsB.splice(14, 0, "| Added row | New | Even row |"); // 16th unified tbody row = even
  const table = (rows: string[]) => `| Item | Value | Note |\n| --- | --- | --- |\n${rows.join("\n")}\n`;

  const bench = await openFolder({ files: { "a.md": table(rowsA), "b.md": table(rowsB) } });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);

  const count = view.frame.locator(".rst-diff-count");
  await expect(count).toHaveText("4 changes");

  // Overview markers reflect all 4 stops and jumping via the last marker scrolls directly to Row 28.
  const markers = view.frame.locator(".rst-diff-marker");
  await expect(markers).toHaveCount(4);
  await markers.last().click();
  await expect(count).toHaveText("Change 4 of 4");
  const row28Visible = await view.frame.locator(".rst-diff").evaluate((dom) => {
    const tr = dom.querySelector("tr[data-current]");
    const bar = dom.querySelector(".rst-diff-bar")!.getBoundingClientRect();
    const rect = tr!.getBoundingClientRect();
    const box = dom.getBoundingClientRect();
    return Boolean(tr?.textContent?.includes("Row 28") && rect.top >= bar.bottom - 1 && rect.bottom <= box.bottom + 1);
  });
  expect(row28Visible).toBe(true);

  // Even added and even removed rows keep their diff tints instead of gray zebra striping.
  const evenRowCheck = await view.frame.locator(".rst-diff").evaluate((dom) => {
    const trs = [...dom.querySelectorAll("tbody tr")];
    const added = dom.querySelector('tbody tr[data-rst-diff="added"]')!;
    const removed = dom.querySelector('tbody tr[data-rst-diff="removed"]')!;
    const sameEven = trs.find((tr, i) => i % 2 === 1 && !tr.hasAttribute("data-rst-diff"))!;
    const sameBg = getComputedStyle(sameEven).backgroundColor;
    return {
      addedEven: (trs.indexOf(added) + 1) % 2 === 0,
      removedEven: (trs.indexOf(removed) + 1) % 2 === 0,
      addedDiffers: getComputedStyle(added).backgroundColor !== sameBg,
      removedDiffers: getComputedStyle(removed).backgroundColor !== sameBg,
    };
  });
  expect(evenRowCheck).toEqual({ addedEven: true, removedEven: true, addedDiffers: true, removedDiffers: true });

  // Switching to side-by-side keeps all 4 table row stops and navigates to the first change.
  await view.frame.getByRole("button", { name: "Side by side" }).click();
  await expect(count).toHaveText("Change 4 of 4");
  await view.frame.getByRole("button", { name: "Next change" }).click();
  await expect(count).toHaveText("Change 1 of 4");
  await expect(view.frame.locator("tr[data-current]").first()).toContainText("Row 2");
});

test("split layout reveals a changed far column inside a wide RTL table", async ({ openFolder }) => {
  const cols = Array.from({ length: 12 }, (_, i) => `ستون ${i + 1}`);
  const header = `| ${cols.join(" | ")} |\n| ${cols.map(() => "---").join(" | ")} |`;
  const row = (last: string) =>
    `| ${Array.from({ length: 11 }, (_, i) => `مقدار طولانی برای ستون ${i + 1}`).join(" | ")} | ${last} |`;
  const doc = (last: string) => `${header}\n${row("مقدار یکسان")}\n${row(last)}\n`;

  const bench = await openFolder({
    files: { "a.md": doc("مقدار قدیمی آخر"), "b.md": doc("مقدار جدید آخر") },
    settings: { "raasta.diffLayout": "split" },
  });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  const view = await changes(bench);

  await view.frame.getByRole("button", { name: "Next change" }).click();
  const visible = await view.frame.locator(".rst-diff").evaluate((dom) => {
    const newCell = dom.querySelector(".rst-diff-cell:last-child tr[data-current] td:last-child")!;
    const table = newCell.closest("table")!;
    const t = table.getBoundingClientRect();
    const c = newCell.getBoundingClientRect();
    return { overflows: table.scrollWidth > table.clientWidth, inView: c.left >= t.left - 1 && c.right <= t.right + 1 };
  });
  expect(visible).toEqual({ overflows: true, inView: true });
});

test("the tab comes back after a reload", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one\n", "b.md": "two\n" } });
  await compare(bench, "a.md", "b.md");
  await bench.command("raasta.showChanges");
  await changes(bench);
  await bench.page.waitForTimeout(500);
  await bench.reload();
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
  test(`a restored tab says that its ${what} is gone`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { "a.md": "one\n" }, before: commit });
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
    await bench.reload();
    await expect(async () => {
      const view = await bench.view();
      await expect(view.frame.locator(".raasta-notice")).toContainText("can't be compared", { timeout: 500 });
      await expect(view.frame.locator(".rst-diff")).toBeHidden({ timeout: 500 });
    }).toPass({ timeout: 30_000 });
  });

test("a comparison that cannot be shown is explained, and comes back once it can", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one\n", "b.md": "two\n" } });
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

test("Open in Raasta opens the file whose button was clicked", async ({ openFolder }) => {
  const bench = await openFolder({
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

test("code in either version never runs, and the CSP holds", async ({ openFolder }) => {
  const evil = (n: number) =>
    `{(globalThis.ran = ${n})}\n\n<img src="x" onError="globalThis.ran = 2" />\n\n<script>globalThis.ran = 3</script>\n\n$x^${n}$\n\nEnd ${n}\n`;
  const bench = await openFolder({ files: { "a.mdx": evil(1), "b.mdx": evil(2) } });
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
