import { persian } from "../fixtures/persian";
import { fa } from "../src/i18n/fa";
import { test, expect } from "@playwright/test";

// Use real Chromium handles in a disposable origin. Only the native file picker is replaced.
test("offline disk edits, metadata, bookmarks, conflicts and browser isolation", async ({ page, context }) => {
  const nativeDialogs: string[] = [];
  page.on("dialog", (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Vault", { create: true });
    window.showOpenFilePicker = async () => [await (await window.showDirectoryPicker()).getFileHandle("Daily.md")];
  });
  await page.goto("/");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("Note title");
  await title.fill("Browser draft");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const dir = await window.showDirectoryPicker();
    const file = await dir.getFileHandle("Daily.md", { create: true });
    const stream = await file.createWritable();
    await stream.write("Original");
    await stream.close();
  });
  const disk = () =>
    page.evaluate(async () =>
      (await (await (await window.showDirectoryPicker()).getFileHandle("Daily.md")).getFile()).text(),
    );
  // Reading throws while the app replaces the file. toPass retries that, expect.poll does not.
  const expectOnDisk = (text: string) =>
    expect(async () => expect(await disk()).toContain(text)).toPass({ timeout: 5_000 });
  await context.setOffline(true);
  await btn("Workspaces").click();
  await btn("Open local folder").click();
  await expect(title).toHaveValue("Daily");
  const editor = page.locator(".ProseMirror").first();
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(` ${persian.hello}`);
  await expectOnDisk(persian.hello);
  await page.getByLabel("Add tag").fill("daily");
  await page.getByLabel("Add tag").press("Enter");
  await expectOnDisk('tags: ["daily"]');
  await btn("Workspaces").click();
  await btn("Browser").click();
  await expect(title).toHaveValue("Browser draft");
  await page.reload();
  await btn("Workspaces").click();
  const forget = btn("Forget access Vault");
  await expect(forget).toBeVisible();
  const menu = page.locator("fieldset").filter({ has: forget });
  await expect.poll(() => menu.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await btn("Vault").click();
  await expect(title).toHaveValue("Daily");
  await btn("Workspaces").click();
  await btn("Open Markdown file").click();
  await expect(btn("Workspaces")).toContainText("Daily.md");
  await expect(page.getByRole("heading", { name: "Daily", exact: true })).toBeVisible();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("local");
  await page.evaluate(async () => {
    const [file] = await window.showOpenFilePicker();
    const stream = await file.createWritable();
    await stream.write("External");
    await stream.close();
  });
  await expect(page.getByRole("alert")).toContainText("changed on disk");
  expect(await disk()).toBe("External");
  const alertDialog = page.getByRole("alertdialog");
  await btn("Reload from disk").click();
  await expect(alertDialog).toContainText("Discard this draft and reload from disk?");
  await alertDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(alertDialog).toBeHidden();
  await expect(editor).toContainText("local");
  await btn("Reload from disk").click();
  await expect(alertDialog).toContainText("Discard this draft and reload from disk?");
  await alertDialog.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(alertDialog).toBeHidden();
  await expect(editor).toContainText("External");
  expect(nativeDialogs).toEqual([]);
});

test("empty folder, rename, nested move, safe trash and new browser workspace", async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Vault", { create: true });
  });
  await page.goto("/");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const title = page.getByLabel("Note title");
  await btn("Workspaces").click();
  await btn("Open local folder").click();
  await expect(btn("Workspaces")).toContainText("Vault");
  await page.locator("main").getByText("New note").click();
  await expect(title).toHaveValue("Untitled");
  await expect(btn("Rename")).toHaveCount(0);
  await title.fill("Cancelled");
  await title.press("Escape");
  await expect(title).toHaveValue("Untitled");
  await title.fill("Invalid/Name");
  await title.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Enter a name without slashes or control characters.");
  await expect(title).toHaveValue("Untitled");
  await title.fill("Journal");
  await title.press("Enter");
  await expect(title).toHaveValue("Journal");
  await title.fill("Daily");
  await title.blur();
  await expect(title).toHaveValue("Daily");
  await btn("New folder").click();
  await page.getByLabel("Folder name").fill("Writing");
  await page.getByLabel("Folder name").press("Enter");
  await expect(btn("Writing")).toBeVisible();
  await page.locator("[data-note-id]").filter({ hasText: "Daily" }).dragTo(btn("Writing"));
  await expect(page.getByLabel("Move to folder")).toContainText("Writing");
  await btn("Delete note").click();
  await btn("Delete").click();
  await expect(title).toHaveCount(0);
  const trashed = await page.evaluate(async () => {
    const dir = await window.showDirectoryPicker();
    const trash = await dir.getDirectoryHandle(".raasta-trash");
    for await (const name of trash.keys()) return name;
  });
  expect(trashed).toMatch(/-Daily.md$/);
  const nativeDialogs: string[] = [];
  page.on("dialog", (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  await btn("Workspaces").click();
  await btn("New browser workspace").click();
  const createDialog = page.getByRole("dialog", { name: "New browser workspace" });
  await expect(createDialog.getByLabel("Workspace name")).toBeFocused();
  await createDialog.getByLabel("Workspace name").fill("Personal");
  await createDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(createDialog).toBeHidden();
  await expect(btn("Workspaces")).toContainText("Personal");
  await title.fill("Mine");
  await btn("Workspaces").click();
  await btn("Browser").click();
  await expect(title).toHaveValue("");
  expect(nativeDialogs).toEqual([]);
});

test("folder scans skip invalid UTF-8 and list its relative filename", async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Vault", { create: true });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const vault = await window.showDirectoryPicker();
    const nested = await vault.getDirectoryHandle("Archive", { create: true });
    const valid = await vault.getFileHandle("Daily.md", { create: true });
    const invalid = await nested.getFileHandle("Invalid.markdown", { create: true });
    const good = await valid.createWritable();
    const bad = await invalid.createWritable();
    await good.write("Readable");
    await bad.write(new Uint8Array([0xff]));
    await good.close();
    await bad.close();
  });
  await page.getByRole("button", { name: "Workspaces" }).click();
  await page.getByRole("button", { name: "Open local folder" }).click();
  await expect(page.getByLabel("Note title")).toHaveValue("Daily");
  await expect(page.getByRole("status").filter({ hasText: "Some Markdown files were skipped." })).toContainText(
    "Archive/Invalid.markdown",
  );
  await expect(page.locator(".ProseMirror")).toContainText("Readable");
});

test("cancel and deny access without losing the browser draft, then handle unsupported browsers", async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Preserved");
  await page.getByLabel("Workspaces").click();
  await page.getByText("Open local folder").click();
  await expect(page.getByRole("alert")).toContainText("Denied");
  await expect(title).toHaveValue("Preserved");
  await page.evaluate(() => {
    delete (window as any).showDirectoryPicker;
  });
  await page.getByLabel("Workspaces").click();
  await page.getByLabel("Workspaces").click();
  await expect(page.getByText(/Direct folder access requires/)).toBeVisible();
  await expect(title).toHaveValue("Preserved");
});

test("workspace switcher expands above the footer without shifting its trigger", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Workspaces" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  const initial = await trigger.boundingBox();
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator('[id="' + (await trigger.getAttribute("aria-controls")) + '"]');
  await expect(panel).toHaveCSS("animation-name", "collapsible-down");
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Browser", { exact: true })).toHaveCount(0);
  await panel.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
  });
  const bounds = await panel.boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(initial!.y + 1);
  expect((await trigger.boundingBox())!.y).toBeCloseTo(initial!.y, 0);
  await page.keyboard.press("Space");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
});

test("workspace icons and pinned notes persist and stay isolated per workspace", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Workspaces" });

  // Change Browser workspace icon to Rocket emoji via right-click menu
  await trigger.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: /Emoji/ }).click();
  await dialog.getByLabel("Search icons and emoji…").fill("rocket");
  await dialog.getByRole("button", { name: "Rocket", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText("🚀");

  // Create and pin two notes in Browser workspace
  const title = page.getByLabel("Note title");
  await title.fill("Pinned One");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(title).toHaveValue("");
  await title.fill("Pinned Two");
  await page.locator("[data-note-id]").filter({ hasText: "Pinned One" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin note" }).click();
  await page.locator("[data-note-id]").filter({ hasText: "Pinned Two" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin note" }).click();

  const shelf = page.locator("[data-pinned-notes]");
  await expect(shelf).toContainText("Pinned One");
  await expect(shelf).toContainText("Pinned Two");

  // Click pinned tile to switch notes
  await shelf.getByRole("button", { name: "Pinned One", exact: true }).click();
  await expect(title).toHaveValue("Pinned One");

  // Switch to a new browser workspace: pinned shelf must be empty and icon default
  const nativeDialogs: string[] = [];
  page.on("dialog", (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  await trigger.click();
  await page.getByRole("button", { name: "New browser workspace" }).click();
  const createDialog = page.getByRole("dialog", { name: "New browser workspace" });
  await createDialog.getByLabel("Workspace name").fill("Work");
  await createDialog.getByLabel("Workspace name").press("Enter");
  await expect(createDialog).toBeHidden();
  await expect(trigger).toContainText("Work");
  expect(nativeDialogs).toEqual([]);
  await expect(trigger).not.toContainText("🚀");
  await expect(shelf).toHaveCount(0);

  // Set a Lucide icon on Work workspace
  await trigger.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  await dialog.getByLabel("Search icons and emoji…").fill("briefcase");
  await dialog.getByRole("button", { name: "Work", exact: true }).click();
  await expect(trigger.locator(".lucide-briefcase")).toBeVisible();

  // Switch back to Browser: icon & pinned notes are still there across reload
  await trigger.click();
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  await expect(trigger).toContainText("🚀");
  await expect(shelf).toContainText("Pinned One");
  await expect(shelf).toContainText("Pinned Two");
  await page.reload();
  await expect(page.getByRole("button", { name: "Workspaces" })).toContainText("🚀");
  await expect(page.locator("[data-pinned-notes]")).toContainText("Pinned One");

  // Unpin one note via the tile's unpin button
  await page.locator("[data-pinned-note-id]").filter({ hasText: "Pinned One" }).hover();
  await page.getByRole("button", { name: "Unpin Pinned One", exact: true }).click();
  await expect(page.locator("[data-pinned-notes]")).not.toContainText("Pinned One");
  await expect(page.locator("[data-pinned-notes]")).toContainText("Pinned Two");
});

test("new browser workspace dialog validates, trims, cancels cleanly, and respects RTL", async ({ page }) => {
  const nativeDialogs: string[] = [];
  page.on("dialog", (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Workspaces" });
  const title = page.getByLabel("Note title");
  await title.fill("Keep me");
  await expect(page.getByText("Saved locally")).toBeVisible();

  await trigger.click();
  await page.getByRole("button", { name: "New browser workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "New browser workspace" });
  const input = dialog.getByLabel("Workspace name");
  await expect(input).toBeFocused();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Enter a workspace name.");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toBeVisible();

  await input.fill("   ");
  await input.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("Enter a workspace name.");
  await expect(dialog).toBeVisible();

  await input.fill("Cancelled");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText("Browser");
  await expect(title).toHaveValue("Keep me");

  await trigger.click();
  await expect(page.getByRole("button", { name: "Cancelled", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "New browser workspace" }).click();
  await input.fill("  Notes  ");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText("Browser");

  await trigger.click();
  await expect(page.getByRole("button", { name: "Notes", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "New browser workspace" }).click();
  await input.fill("  Notes  ");
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText("Notes");

  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog");
  await settings.getByLabel("Language").click();
  await page.getByRole("option", { name: "فارسی" }).click();
  await settings.getByLabel(fa.messages["Close settings"]).click();

  await page.getByRole("button", { name: fa.messages.Workspaces }).click();
  await page.getByRole("button", { name: fa.messages["New browser workspace"] }).click();
  const faDialog = page.getByRole("dialog", { name: fa.messages["New browser workspace"] });
  await expect(faDialog).toHaveAttribute("dir", "rtl");
  await expect(faDialog.getByLabel(fa.messages["Workspace name"])).toBeVisible();
  await faDialog.getByRole("button", { name: fa.messages.Cancel, exact: true }).click();
  await expect(faDialog).toBeHidden();
  expect(nativeDialogs).toEqual([]);
});

test("workspace switcher animates closing when selecting a workspace", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Workspaces" });
  await trigger.click();
  await page.getByRole("button", { name: "New browser workspace" }).click();
  const createDialog = page.getByRole("dialog", { name: "New browser workspace" });
  await createDialog.getByLabel("Workspace name").fill("Projects");
  await createDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(trigger).toContainText("Projects");

  const closeAnim = page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const onStart = (event: AnimationEvent) => {
          if (
            event.target instanceof Element &&
            event.target.matches('[data-slot="collapsible-content"][data-state="closed"]')
          ) {
            clearTimeout(timer);
            document.removeEventListener("animationstart", onStart, true);
            resolve(event.animationName);
          }
        };
        const timer = setTimeout(() => {
          document.removeEventListener("animationstart", onStart, true);
          resolve("");
        }, 1000);
        document.addEventListener("animationstart", onStart, true);
      }),
  );

  await trigger.click();
  await page.getByRole("button", { name: "Browser", exact: true }).click();
  expect(await closeAnim).toBe("collapsible-up");
  await expect(trigger).toContainText("Browser");
});

test("browser workspace removal confirms clearly, preserves Browser, and handles active removal safely", async ({
  page,
}) => {
  const nativeDialogs: string[] = [];
  page.on("dialog", (d) => {
    nativeDialogs.push(d.message());
    void d.dismiss();
  });
  await page.goto("/");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const trigger = btn("Workspaces");
  const title = page.getByLabel("Note title");

  await title.fill("Home note");
  await expect(page.getByText("Saved locally")).toBeVisible();

  // Create two custom browser workspaces: Inactive and Active
  await trigger.click();
  await btn("New browser workspace").click();
  const createDialog = page.getByRole("dialog", { name: "New browser workspace" });
  await createDialog.getByLabel("Workspace name").fill("Scratchpad");
  await createDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(trigger).toContainText("Scratchpad");
  await title.fill("Disposable note");
  await expect(page.getByText("Saved locally")).toBeVisible();

  await trigger.click();
  await btn("New browser workspace").click();
  await createDialog.getByLabel("Workspace name").fill("Active temp");
  await createDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(trigger).toContainText("Active temp");
  await title.fill("Unsaved active note");

  // Built-in Browser workspace never exposes a delete action
  await trigger.click();
  await expect(btn("Delete workspace Browser")).toHaveCount(0);

  // Cancel deleting an inactive browser workspace
  const deleteScratchpad = btn("Delete workspace Scratchpad");
  await expect(deleteScratchpad).toBeVisible();
  const menu = page.locator("fieldset").filter({ has: deleteScratchpad });
  await expect.poll(() => menu.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await deleteScratchpad.click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Delete workspace?");
  await expect(confirm).toContainText("Scratchpad");
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(trigger).toContainText("Active temp");

  // Confirm deleting the inactive browser workspace
  await trigger.click();
  await btn("Delete workspace Scratchpad").click();
  await expect(confirm).toContainText("Scratchpad");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(trigger).toContainText("Active temp");
  await trigger.click();
  await expect(btn("Scratchpad")).toHaveCount(0);
  await trigger.click();

  // Delete the active browser workspace via its context menu without a second discard prompt
  await trigger.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete workspace" }).click();
  await expect(confirm).toContainText("Delete workspace?");
  await expect(confirm).toContainText("Active temp");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(trigger).toContainText("Browser");
  await expect(title).toHaveValue("Home note");

  // Built-in Browser workspace cannot be deleted from its context menu either
  await trigger.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Delete workspace" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Reload confirms both deleted workspaces are gone and Browser note is intact
  await page.reload();
  await expect(trigger).toContainText("Browser");
  await expect(title).toHaveValue("Home note");
  await trigger.click();
  await expect(btn("Scratchpad")).toHaveCount(0);
  await expect(btn("Active temp")).toHaveCount(0);
  expect(nativeDialogs).toEqual([]);
});

test("delete workspace confirmation respects RTL in Persian", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Workspaces" });
  await trigger.click();
  await page.getByRole("button", { name: "New browser workspace" }).click();
  const createDialog = page.getByRole("dialog", { name: "New browser workspace" });
  await createDialog.getByLabel("Workspace name").fill("یادداشت‌ها");
  await createDialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(trigger).toContainText("یادداشت‌ها");

  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog");
  await settings.getByLabel("Language").click();
  await page.getByRole("option", { name: "فارسی" }).click();
  await settings.getByLabel(fa.messages["Close settings"]).click();

  const faTrigger = page.getByRole("button", { name: fa.messages.Workspaces });
  await faTrigger.click({ button: "right" });
  await page.getByRole("menuitem", { name: fa.messages["Delete workspace"] }).click();
  const faConfirm = page.getByRole("alertdialog");
  await expect(faConfirm).toHaveAttribute("dir", "rtl");
  await expect(faConfirm).toContainText(fa.messages["Delete workspace?"]);
  await expect(faConfirm).toContainText("یادداشت‌ها");
  await faConfirm.getByRole("button", { name: fa.messages.Cancel, exact: true }).click();
  await expect(faConfirm).toBeHidden();
});
