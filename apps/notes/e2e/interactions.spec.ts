import { persian } from "../fixtures/persian";
import { expect, test, type Page } from "@playwright/test";

async function createFolder(page: Page, name: string) {
  await page.getByRole("button", { name: "New folder", exact: true }).click();
  const input = page.getByLabel("Folder name");
  await input.fill(name);
  await input.press("Enter");
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
}

test("move a saved note between folders and root while offline", async ({ page, context }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Travel");
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.insertText("Keep this text");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await createFolder(page, "Work");
  await createFolder(page, "Personal");
  const note = page.locator("[data-note-id]").filter({ hasText: "Travel" });
  const folder = page.getByLabel("Move to folder");
  for (const name of ["Work", "Personal"]) {
    await note.dragTo(page.getByRole("button", { name, exact: true }));
    await expect(folder).toContainText(name);
  }
  await page.reload();
  await expect(folder).toContainText("Personal");
  await expect(title).toHaveValue("Travel");
  await expect(page.locator(".ProseMirror").first()).toContainText("Keep this text");
  await note.dragTo(page.locator("[data-tree-root]").first());
  await expect(folder).toContainText("Unfiled");
});

test("quick switcher flushes pending edits", async ({ page }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Inbox");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(title).toHaveValue("");
  await title.fill("Second draft");
  await page.keyboard.press("ControlOrMeta+p");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill("Inbox");
  await page.keyboard.press("Enter");
  await expect(title).toHaveValue("Inbox");
  await page.getByRole("navigation").getByText("Second draft").click();
  await expect(title).toHaveValue("Second draft");
});

for (const platform of ["Linux x86_64", "MacIntel"]) {
  test(`workspace shortcuts use exact modifiers on ${platform}`, async ({ page }) => {
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, "platform", { value });
    }, platform);
    await page.goto("/");
    await page.locator('button[data-mode="source"]').click();
    const source = page.locator(".cm-content");
    await source.focus();
    const apple = platform === "MacIntel";
    const primary = { metaKey: apple, ctrlKey: !apple };
    const other = { metaKey: !apple, ctrlKey: apple };
    const press = (event: Pick<KeyboardEventInit, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">) =>
      page.evaluate(
        (init) =>
          !document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
          ),
        event,
      );
    const quick = { key: "p", code: "KeyP" };
    const dialog = page.getByRole("dialog", { name: "Quick switch" });
    await press({ ...quick, ...other });
    await press({ ...quick, ...primary, shiftKey: true });
    await press({ ...quick, ...primary, altKey: true });
    await expect(dialog).toBeHidden();
    expect(await press({ ...quick, ...primary })).toBe(true);
    await expect(dialog).toBeVisible();
    expect(await press({ ...quick, ...primary })).toBe(true);
    await expect(dialog).toBeHidden();

    await source.focus();
    const reading = { key: apple ? "√" : "v", code: "KeyV" };
    const reader = page.getByRole("article", { name: "Reading view" });
    await press({ ...reading, ...primary });
    await press({ ...reading, ...other, altKey: true });
    await press({ ...reading, ctrlKey: true, metaKey: true, altKey: true });
    await expect(reader).toBeHidden();
    expect(await press({ ...reading, ...primary, altKey: true })).toBe(true);
    await expect(reader).toBeVisible();
    expect(await press({ ...reading, ...primary, altKey: true })).toBe(true);
    await expect(reader).toBeHidden();
  });
}

test("folder drag prevents cycles and keyboard menu can move back to root", async ({ page }) => {
  await page.goto("/");
  await createFolder(page, "Parent");
  await createFolder(page, "Child");
  const parent = page.getByRole("button", { name: "Parent", exact: true });
  const child = page.getByRole("button", { name: "Child", exact: true });
  await child.dragTo(parent);
  await parent.click();
  await expect(child).toBeHidden();
  await parent.click();
  await parent.dragTo(child);
  await expect(parent).toBeVisible();
  const more = page.getByRole("button", { name: "More actions for Child" });
  await more.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move to…" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("menuitem", { name: "Root" }).press("Enter");
  await parent.click();
  await expect(child).toBeVisible();
});

test("inline folder cancel, whole-area nested drops, and collapse animation", async ({ page }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  const folder = page.getByLabel("Move to folder");

  await page.getByRole("button", { name: "New folder", exact: true }).click();
  const folderInput = page.getByLabel("Folder name");
  await expect(folderInput).toBeVisible();
  await folderInput.fill("Cancelled");
  await folderInput.press("Escape");
  await expect(folderInput).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancelled", exact: true })).toHaveCount(0);

  await title.fill("Loose note");
  await expect(page.getByRole("button", { name: "Loose note", exact: true })).toBeVisible();

  await createFolder(page, "Outer");
  await page.getByRole("button", { name: "Outer", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "New subfolder" }).click();
  await folderInput.fill("Inner");
  await folderInput.press("Enter");
  await expect(page.getByRole("button", { name: "Inner", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "New note", exact: true }).click();
  await title.fill("Outer child");
  await expect(page.getByRole("button", { name: "Outer child", exact: true })).toBeVisible();
  const outerChild = page.locator("[data-note-id]").filter({ hasText: "Outer child" });
  await outerChild.dragTo(page.getByRole("button", { name: "Outer", exact: true }));
  await expect(folder).toHaveText("Outer");

  await page.getByRole("button", { name: "New note", exact: true }).click();
  await title.fill("Inner child");
  await expect(page.getByRole("button", { name: "Inner child", exact: true })).toBeVisible();
  const innerChild = page.locator("[data-note-id]").filter({ hasText: "Inner child" });
  await innerChild.dragTo(page.getByRole("button", { name: "Inner", exact: true }));
  await expect(folder).toHaveText("Outer / Inner");

  const looseNote = page.locator("[data-note-id]").filter({ hasText: "Loose note" });
  await looseNote.click();
  await expect(folder).toContainText("Unfiled");

  await looseNote.dragTo(outerChild);
  await expect(folder).toHaveText("Outer");

  await looseNote.dragTo(innerChild);
  await expect(folder).toHaveText("Outer / Inner");

  const waitForCollapsibleAnimation = () =>
    page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const onStart = (e: AnimationEvent) => {
            if (e.target instanceof Element && e.target.matches('[data-slot="collapsible-content"]')) {
              clearTimeout(timer);
              document.removeEventListener("animationstart", onStart, true);
              resolve(e.animationName);
            }
          };
          const timer = setTimeout(() => {
            document.removeEventListener("animationstart", onStart, true);
            resolve("");
          }, 1000);
          document.addEventListener("animationstart", onStart, true);
        }),
    );

  const outerButton = page.getByRole("button", { name: "Outer", exact: true });
  const outerContent = page.locator('[data-slot="collapsible-content"]').first();
  await expect(outerContent).toHaveAttribute("data-state", "open");

  const collapseAnim = waitForCollapsibleAnimation();
  await outerButton.click();
  expect(await collapseAnim).toContain("collapsible");
  await expect(innerChild).toBeHidden();

  const expandAnim = waitForCollapsibleAnimation();
  await outerButton.click();
  expect(await expandAnim).toContain("collapsible");
  await expect(outerContent).toHaveAttribute("data-state", "open");
  await expect(innerChild).toBeVisible();

  await outerButton.click();
  await expect(innerChild).toBeHidden();
  await outerButton.hover();
  await page.getByRole("button", { name: "New note in Outer", exact: true }).click();
  await expect(title).toHaveValue("");
  await expect(folder).toHaveText("Outer");
  await expect(outerContent).toHaveAttribute("data-state", "open");
});

test("focus mode toggles Raasta obsidian preset without losing edits and persists", async ({ page }) => {
  await page.goto("/");
  const body = page.locator(".ProseMirror").first();
  await body.click();
  await page.keyboard.insertText("Keep editing in focus mode");
  await expect(page.getByText("Saving…")).toBeVisible();
  await expect(page.getByText("Saved locally")).toBeVisible();

  const focusBtn = page.getByRole("button", { name: "Focus mode", exact: true });
  const editorRoot = page.locator(".rst-editor").first();
  await expect(page.locator(".rst-toolbar")).toBeVisible();
  await expect(focusBtn).toHaveAttribute("aria-pressed", "false");

  await focusBtn.click();
  await expect(focusBtn).toHaveAttribute("aria-pressed", "true");
  await expect(editorRoot).toHaveClass(/rst-preset-obsidian/);
  await expect(page.locator(".rst-toolbar")).toHaveCount(0);
  const header = page.locator("main > header");
  await expect(header).toHaveAttribute("data-focus-hidden", "true");
  await expect.poll(async () => (await header.boundingBox())?.y ?? 0).toBeLessThanOrEqual(-40);
  await page.mouse.move(600, 4);
  await expect(header).not.toHaveAttribute("data-focus-hidden", "true");
  await expect.poll(async () => Math.abs((await header.boundingBox())?.y ?? 99)).toBeLessThan(1);
  await body.click();
  await expect(body).toContainText("Keep editing in focus mode");
  await page.keyboard.insertText(" and after");
  await expect(page.getByText("Saving…")).toBeVisible();
  await expect(page.getByText("Saved locally")).toBeVisible();

  await page.reload();
  await expect(page.locator("main > header")).toHaveAttribute("data-focus-hidden", "true");
  await page.mouse.move(600, 4);
  await expect(page.getByRole("button", { name: "Focus mode", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".rst-editor").first()).toHaveClass(/rst-preset-obsidian/);
  await expect(page.locator(".rst-toolbar")).toHaveCount(0);
  await expect(page.locator(".ProseMirror").first()).toContainText("Keep editing in focus mode and after");

  await page.getByRole("button", { name: "Focus mode", exact: true }).click();
  await expect(page.getByRole("button", { name: "Focus mode", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".rst-toolbar")).toBeVisible();
  await expect(page.locator(".rst-editor").first()).not.toHaveClass(/rst-preset-obsidian/);
  await expect(page.locator("main > header")).not.toHaveAttribute("data-focus-hidden", "true");
});

test("folder icon picker supports searching Lucide icons, Emoji, persistence, and reset", async ({ page }) => {
  await page.goto("/");
  await createFolder(page, "Projects");
  const folderBtn = page.getByRole("button", { name: "Projects", exact: true });

  // Pick a Lucide icon via search
  await folderBtn.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByLabel("Search icons and emoji…");
  await search.fill("docker");
  await dialog.getByRole("button", { name: "Server", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(folderBtn.locator(".lucide-server")).toBeVisible();

  // Persist across reload and rename
  await page.reload();
  await expect(page.getByRole("button", { name: "Projects", exact: true }).locator(".lucide-server")).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Folder name").fill("Infra");
  await page.getByLabel("Folder name").press("Enter");
  const infraBtn = page.getByRole("button", { name: "Infra", exact: true });
  await expect(infraBtn.locator(".lucide-server")).toBeVisible();

  // Switch to Emoji tab, search, and pick an emoji
  await infraBtn.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  await dialog.getByRole("tab", { name: /Emoji/ }).click();
  await search.fill("rocket");
  await dialog.getByRole("button", { name: "Rocket", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(infraBtn).toContainText("🚀");

  // Persists across reload and resets to default folder icon
  await page.reload();
  const reloadedInfra = page.getByRole("button", { name: "Infra", exact: true });
  await expect(reloadedInfra).toContainText("🚀");
  await reloadedInfra.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  await dialog.getByRole("button", { name: "Remove icon" }).click();
  await expect(dialog).toBeHidden();
  await expect(reloadedInfra).not.toContainText("🚀");
  await expect(reloadedInfra.locator(".lucide-folder, .lucide-folder-open")).toBeVisible();
});

test("sidebar empty space right-click menu creates root folders and notes", async ({ page }) => {
  await page.goto("/");
  const emptySpace = page.locator("[data-tree-empty]");
  await emptySpace.click({ button: "right" });
  await page.getByRole("menuitem", { name: "New folder" }).click();
  const folderInput = page.getByLabel("Folder name");
  await expect(folderInput).toBeFocused();
  await folderInput.fill("Root folder");
  await folderInput.press("Enter");
  const folderBtn = page.getByRole("button", { name: "Root folder", exact: true });
  await expect(folderBtn).toBeVisible();

  await emptySpace.click({ button: "right" });
  await page.getByRole("menuitem", { name: "New note" }).click();
  await expect(page.getByLabel("Note title")).toHaveValue("");
  await expect(page.getByLabel("Move to folder")).toContainText("Unfiled");

  // Folder right-click still opens the folder menu instead of the empty-space menu
  await folderBtn.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "New subfolder" })).toBeVisible();
});

test("drop Markdown files into a folder or the editor without replacing the open draft", async ({ page }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Draft");
  await createFolder(page, "Writing");
  const files = await page.evaluateHandle((hello) => {
    const data = new DataTransfer();
    data.items.add(new File(["First body"], "One.md"));
    data.items.add(new File([hello], "Two.MARKDOWN"));
    data.items.add(new File(["ignore"], "Bad.png"));
    return data;
  }, persian.hello);
  const folder = page.getByRole("button", { name: "Writing", exact: true });
  await folder.dispatchEvent("dragover", { dataTransfer: files });
  await expect(page.getByText(/Drop to import Markdown/)).toContainText("Writing");
  await folder.dispatchEvent("drop", { dataTransfer: files });
  await expect(title).toHaveValue("Two");
  await expect(page.getByLabel("Move to folder")).toContainText("Writing");
  await expect(page.locator(".ProseMirror").first()).toContainText(persian.hello);
  const nav = page.getByRole("navigation");
  await expect(nav.getByText("One")).toBeVisible();
  await expect(nav.getByText("Bad")).toHaveCount(0);
  await nav.getByText("Draft").click();
  const editor = page.locator(".ProseMirror").first();
  await editor.click();
  await page.keyboard.type("Keep this");
  const one = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["New body"], "Three.md"));
    return data;
  });
  await editor.dispatchEvent("drop", { dataTransfer: one });
  await expect(title).toHaveValue("Three");
  await nav.getByText("Draft").click();
  await expect(editor).toHaveText("Keep this");
});
