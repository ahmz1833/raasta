import { persian } from "../fixtures/persian";
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("edit and reopen offline, import and export Persian Markdown", async ({ page, context }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title", { exact: true });
  await title.fill("First");
  const body = page.locator(".ProseMirror").first();
  await body.click();
  await page.keyboard.type("Here is my note");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(title).toHaveValue("First");
  await expect(body).toContainText("Here is my note");
  await page.getByText("New note").click();
  await expect(title).toHaveValue("");
  await title.fill("Second");
  await page.getByRole("navigation").getByText("First").click();
  await expect(title).toHaveValue("First");
  await expect(page.getByRole("navigation")).toContainText("Second");
  const md = persian.markdown;
  await page
    .locator("aside input[type=file]")
    .setInputFiles({ name: "Test.md", mimeType: "text/markdown", buffer: Buffer.from(md) });
  await expect(title).toHaveValue("Test");
  const event = page.waitForEvent("download");
  await page.getByLabel("Export Markdown").click();
  expect(await readFile(await (await event).path(), "utf8")).toBe(md);
});

test("reloads clean tabs and protects competing edits in dirty tabs", async ({ page, context }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Other note");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(title).toHaveValue("");
  const other = await context.newPage();
  await other.goto("/");
  const otherTitle = other.getByLabel("Note title");
  await otherTitle.fill("Saved elsewhere");
  await other.locator(".ProseMirror").first().click();
  await other.keyboard.insertText("Synced body");
  await expect(other.getByText("Saved locally")).toBeVisible();
  await expect(title).toHaveValue("Saved elsewhere");
  await expect(page.locator(".ProseMirror").first()).toContainText("Synced body");

  await title.fill("Local copy");
  await otherTitle.fill("Remote winner");
  await other.keyboard.press("Control+s");
  await expect(page.getByRole("alert")).toContainText("another tab");
  await expect(title).toHaveValue("Local copy");
  await expect(otherTitle).toHaveValue("Remote winner");
  const previous = page.getByRole("navigation").getByText("Other note", { exact: true });
  const cancel = page.waitForEvent("dialog").then((dialog) => {
    expect(dialog.message()).toContain("Discard and leave this note");
    return dialog.dismiss();
  });
  await previous.click();
  await cancel;
  await expect(title).toHaveValue("Local copy");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reload latest version" }).click();
  await expect(title).toHaveValue("Remote winner");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("reports invalid UTF-8 by filename and imports the valid files", async ({ page }) => {
  await page.goto("/");
  await page.locator("aside input[type=file]").setInputFiles([
    { name: "Broken.md", mimeType: "text/markdown", buffer: Buffer.from([0xff]) },
    { name: "Valid.md", mimeType: "text/markdown", buffer: Buffer.from("Keep this") },
  ]);
  await expect(page.getByLabel("Note title")).toHaveValue("Valid");
  await expect(page.getByText("Broken.md — File is not valid UTF-8.")).toBeVisible();
  await expect(page.getByRole("navigation")).not.toContainText("Broken");
});

test("mobile drawer, search and delete the last note", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Shopping");
  await expect(page.getByText("Saved locally")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByLabel("Toggle notes").click();
  await page.getByPlaceholder("Search notes").fill("abc");
  await expect(page.getByText("No matching notes")).toBeVisible();
  await page.getByPlaceholder("Search notes").fill("shop");
  await page.getByRole("navigation").getByText("Shopping").click();
  await page.getByRole("button", { name: "Delete note", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(title).toHaveValue("");
  await page.reload();
  await expect(title).toHaveValue("");
});

test("upgrade old notes, organize and read offline without losing the draft", async ({ page, context }) => {
  await page.goto("/mark.svg");
  await page.evaluate(
    (hello) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("raasta-notes", 10);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore("notes", { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
          store.add({
            id: "legacy",
            title: "Original",
            content: `**${hello}**`,
            createdAt: 1,
            updatedAt: 1,
            revision: 1,
          });
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      }),
    persian.hello,
  );
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByLabel("Note title")).toHaveValue("Original");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await button("New folder").click();
  await page.getByLabel("Folder name").fill("Work");
  await page.getByLabel("Folder name").press("Enter");
  await expect(button("Work")).toBeVisible();
  await page.getByLabel("Move to folder").click();
  await page.getByRole("option", { name: "Work" }).click();
  await page.getByLabel("Add tag").fill("#Daily");
  await page.getByLabel("Add tag").press("Enter");
  const tagsToggle = page.getByRole("button", { name: /Tags/i });
  await expect(tagsToggle).toHaveAttribute("aria-expanded", "false");
  await expect(button("#daily")).toBeHidden();
  await tagsToggle.click();
  await expect(tagsToggle).toHaveAttribute("aria-expanded", "true");
  await button("#daily").click();
  await expect(page.getByRole("navigation")).toContainText("Original");
  await button("New note").click();
  await expect(page.getByLabel("Note title")).toHaveValue("");
  await expect(button("Remove tag daily")).toBeVisible();
  await expect(page.getByLabel("Move to folder")).toHaveText("Work");
  await page.getByRole("navigation").getByText("Original").click();
  await page.getByLabel("Note title").fill("Journal");
  await button("Reading view").click();
  await expect(page.locator("article strong")).toHaveText(persian.hello);
  await expect(page.locator("[contenteditable=true]:visible")).toHaveCount(0);
  await button("Edit note").click();
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Note title")).toHaveValue("Journal");
  await button("Work").hover();
  await button("Work").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Folder name").fill("Office");
  await page.getByLabel("Folder name").press("Enter");
  await button("Office").hover();
  await button("Office").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete folder" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByLabel("Move to folder")).toContainText("Unfiled");
  await button("Remove tag daily").click();
  await page.getByRole("button", { name: /Tags/i }).click();
  await button("#daily").click();
  await expect(page.getByRole("navigation")).not.toContainText("Journal");
});
