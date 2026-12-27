import { expect, test, type Mode } from "./harness.js";

const BODY =
  "# عنوان سند\r\n\r\nراستا یک ویرایشگر است.\r\n\r\n*  item one\r\n*  item two\r\n\r\nLast paragraph here.\r\n";
const FILE = `\ufeff${BODY}`;
const lf = (text: string) => text.replace(/\r\n/g, "\n");

test("opening a file and switching modes never modifies it", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": FILE } });
  const view = await bench.open("a.md");
  await expect(view.root).toHaveAttribute("data-mode", "split");
  for (const mode of ["wysiwyg", "source", "split"] as Mode[]) await view.setMode(mode);
  await bench.page.waitForTimeout(700);
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

for (const mode of ["split", "wysiwyg"] as Mode[]) {
  test(`typing is one undo step, and undoing it leaves the file clean (${mode})`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { "a.md": FILE } });
    const view = await bench.open("a.md");
    await view.setMode(mode);
    await view.caret("Last");
    await bench.page.keyboard.type("hello brave world ", { delay: 30 });
    await expect
      .poll(async () => (await bench.document("a.md"))!.text)
      .toBe(lf(BODY).replace("Last", "hello brave world Last"));
    await expect.poll(() => bench.document("a.md")).toMatchObject({ dirty: true, version: 2 });

    // The caret must return to the change even after moving away.
    await view.caret("راستا");
    await bench.page.keyboard.press("Control+z");
    await expect.poll(() => bench.document("a.md")).toMatchObject({ text: lf(BODY), dirty: false });
    await expect.poll(() => view.caretText()).toBe("|Last paragraph here.");
    await bench.page.keyboard.press("Control+Shift+Z");
    await expect.poll(() => view.caretText()).toBe("hello brave world |Last paragraph here.");
    // Clicking the toolbar button takes the same way.
    await view.frame.locator("button[data-command=undo]").dispatchEvent("click");
    await expect.poll(() => bench.document("a.md")).toMatchObject({ text: lf(BODY), dirty: false });
  });
}

test("undo works across a mode switch", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": FILE } });
  const view = await bench.open("a.md");
  await view.caret("Last");
  await bench.page.keyboard.type("XYZ");
  await view.setMode("wysiwyg");
  await view.caret("XYZLast");
  await bench.page.keyboard.press("Control+z");
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: lf(BODY), dirty: false });
});

test("saving right after typing writes every character and keeps BOM and CRLF", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": FILE } });
  const view = await bench.open("a.md");
  await view.caret("Last");
  await bench.page.keyboard.type("SAVED");
  await bench.page.keyboard.press("Control+s");
  await expect.poll(() => bench.read("a.md").toString()).toBe(FILE.replace("Last", "SAVEDLast"));
  await expect.poll(async () => (await bench.document("a.md"))!.dirty).toBe(false);

  // A save that does not come from this editor, such as auto save, must collect unsent typing too.
  await bench.page.keyboard.type("AUTO");
  await bench.command("workbench.action.files.save");
  await expect.poll(() => bench.read("a.md").toString()).toBe(FILE.replace("Last", "SAVEDAUTOLast"));
});

test("closing right after typing loses nothing", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": FILE } });
  const view = await bench.open("a.md");
  await view.caret("Last");
  await bench.page.keyboard.type("TAIL");
  await bench.page.keyboard.press("Control+w");
  // Either VS Code asks, or it reopens the changed file. Both keep the text.
  await expect.poll(async () => (await bench.document("a.md"))?.text).toContain("TAILLast");
  await expect.poll(async () => (await bench.document("a.md"))!.dirty).toBe(true);
});

for (const mode of ["source", "wysiwyg"] as Mode[]) {
  test(`fast typing survives outside edits on the same line (${mode})`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { "a.md": "# top\n\nAlpha line here.\n\nEnd.\n" } });
    const view = await bench.open("a.md");
    await view.setMode(mode);
    await view.caret("here.", "after");
    const typed = " the quick brown fox سلام دنیا jumps over lazy dogs again and again";
    const outside = (async () => {
      let done = 0;
      for (let i = 0; i < 30; i++) {
        if (await bench.edit("a.md", 2, 0, "x")) done++;
        await bench.page.waitForTimeout(40);
      }
      return done;
    })();
    await bench.page.keyboard.type(typed, { delay: 25 });
    const count = await outside;
    await expect
      .poll(async () => (await bench.document("a.md"))!.text)
      .toBe(`# top\n\n${"x".repeat(count)}Alpha line here.${typed}\n\nEnd.\n`);
    await expect.poll(() => view.text()).toContain(`${"x".repeat(count)}Alpha line here.${typed}`);
  });

  test(`an input method composition survives an outside edit (${mode})`, async ({ openFolder }) => {
    const bench = await openFolder({ files: { "a.md": "# top\n\nAlpha line here.\n" } });
    const view = await bench.open("a.md");
    await view.setMode(mode);
    await view.caret("Alpha");
    const session = await bench.page.context().newCDPSession(view.frame.parentFrame()!);
    const compose = (text: string) =>
      session.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await compose("س");
    await compose("سل");
    await bench.edit("a.md", 0, 2, "EXT ");
    await bench.page.waitForTimeout(200);
    await compose("سلا");
    await session.send("Input.insertText", { text: "سلام" });
    await expect.poll(async () => (await bench.document("a.md"))!.text).toBe("# EXT top\n\nسلامAlpha line here.\n");
    await expect.poll(() => view.caretText()).toBe("سلام|Alpha line here.");
  });
}

test("two tabs and a text editor share one document and one history", async ({ openFolder }) => {
  const original = "# top\n\nAlpha line here.\n";
  const bench = await openFolder({ files: { "a.md": original } });
  await bench.open("a.md");
  await bench.command("workbench.action.splitEditor");
  const second = await bench.view(2);
  const first = await bench.view(1);
  await second.setMode("wysiwyg");
  await first.caret("Alpha");
  await bench.page.keyboard.type("one ");
  await expect.poll(() => second.text()).toContain("one Alpha");
  await second.caret("Alpha");
  await bench.page.keyboard.type("two ");
  await expect.poll(() => first.text()).toContain("one two Alpha");
  await bench.page.keyboard.press("Control+z");
  await expect.poll(() => first.text()).not.toContain("two");
  await bench.page.keyboard.press("Control+z");
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: original, dirty: false });
  await expect.poll(() => first.text()).not.toContain("one");
});

test("a hidden tab catches up, and a change on disk leaves the file clean", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "# top\n\nAlpha\n", "b.md": "# other\n" } });
  await bench.open("a.md");
  await bench.open("b.md");
  await bench.edit("a.md", 2, 0, "hidden ");
  await bench.host(
    async (vscode, path) => void (await vscode.workspace.textDocuments.find((d) => d.uri.fsPath === path)!.save()),
    bench.path("a.md"),
  );
  bench.write("a.md", "# top\n\nhidden Alpha from git\n");
  await expect.poll(async () => (await bench.document("a.md"))!.text).toContain("from git");
  await bench.open("a.md");
  await expect.poll(async () => (await bench.view()).text()).toContain("hidden Alpha from git");
  await expect.poll(async () => (await bench.document("a.md"))!.dirty).toBe(false);
});
