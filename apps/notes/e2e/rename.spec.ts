import { expect, test, type Page } from "@playwright/test";

async function openVaultWithFiles(page: Page, files: Record<string, string>, folders: string[] = []) {
  await page.addInitScript(
    ({ initialFiles, initialFolders }) => {
      window.showDirectoryPicker = async () => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Vault", { create: true });
        for (const folder of initialFolders) {
          await dir.getDirectoryHandle(folder, { create: true });
        }
        const existing = await Array.fromAsync(dir.keys());
        for (const [name, text] of Object.entries(initialFiles)) {
          if (existing.includes(name)) continue;
          const handle = await dir.getFileHandle(name, { create: true });
          const writer = await handle.createWritable();
          await writer.write(text);
          await writer.close();
        }
        return dir;
      };
    },
    { initialFiles: files, initialFolders: folders },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Workspaces", exact: true }).click();
  await page.getByRole("button", { name: "Open local folder", exact: true }).click();
}

async function readVaultFiles(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async () => {
    const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Vault");
    const result: Record<string, string> = {};
    async function walk(handle: FileSystemDirectoryHandle, prefix: string) {
      for await (const [name, child] of handle.entries()) {
        const rel = prefix ? `${prefix}/${name}` : name;
        if (child.kind === "file") {
          result[rel] = decoder.decode(await (await child.getFile()).arrayBuffer());
        } else if (child.kind === "directory") {
          await walk(child, rel);
        }
      }
    }
    await walk(dir, "");
    return result;
  });
}

test("case-only rename succeeds, preserves content and pins, and collision does not overwrite", async ({ page }) => {
  await openVaultWithFiles(page, {
    "Original.markdown": "\uFEFFline1\r\nline2\nline3\r\n",
    "Other.markdown": "content of Other.markdown",
  });

  const title = page.getByLabel("Note title");
  await page.locator('[data-note-id="Original.markdown"]').click();
  await expect(title).toHaveValue("Original");

  // Pin Original before renaming.
  await page.locator('[data-note-id="Original.markdown"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin note" }).click();
  await expect(page.locator('[data-pinned-note-id="Original.markdown"]')).toBeVisible();

  // Attempt colliding rename onto Other -> must fail and preserve both files & pin.
  await title.fill("Other");
  await title.press("Enter");
  await expect(page.getByRole("alert")).toContainText("That name is already in use.");
  await expect(title).toHaveValue("Original");
  await expect(page.locator('[data-pinned-note-id="Original.markdown"]')).toBeVisible();
  expect((await readVaultFiles(page))["Other.markdown"]).toBe("content of Other.markdown");

  // Case-only rename must succeed and preserve pin & raw bytes.
  await title.fill("original");
  await title.press("Enter");
  await expect(title).toHaveValue("original");
  await expect(page.locator('[data-note-id="original.markdown"]')).toBeVisible();
  await expect(page.locator('[data-pinned-note-id="original.markdown"]')).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  const files = await readVaultFiles(page);
  expect(Object.keys(files).sort()).toEqual(["Other.markdown", "original.markdown"]);
  expect(files["original.markdown"]).toBe("\uFEFFline1\r\nline2\nline3\r\n");

  // Pin survives reload.
  await page.reload();
  await page.getByRole("button", { name: "Workspaces", exact: true }).click();
  await page.getByRole("button", { name: "Vault", exact: true }).click();
  await expect(page.locator('[data-pinned-note-id="original.markdown"]')).toBeVisible();
});

test("blur rename followed immediately by clicking New note runs both actions", async ({ page }) => {
  await openVaultWithFiles(page, {
    "Original.markdown": "content of Original.markdown",
    "Other.markdown": "content of Other.markdown",
  });

  const title = page.getByLabel("Note title");
  await page.locator('[data-note-id="Original.markdown"]').click();
  await expect(title).toHaveValue("Original");

  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" EDITED");

  await title.fill("Renamed");
  await page.getByRole("button", { name: "New note", exact: true }).click();

  await expect(title).toHaveValue("Untitled");
  await expect(page.locator('[data-note-id="Renamed.markdown"]')).toBeVisible();
  await expect(page.locator('[data-note-id="Untitled.md"]')).toBeVisible();

  const files = await readVaultFiles(page);
  expect(files["Renamed.markdown"]).toBe("content of Original.markdown EDITED");
  expect(files["Other.markdown"]).toBe("content of Other.markdown");
  expect(Object.keys(files)).toContain("Untitled.md");
});

test("blur rename followed immediately by clicking another note runs both actions", async ({ page }) => {
  await openVaultWithFiles(page, {
    "Original.markdown": "content of Original.markdown",
    "Other.markdown": "content of Other.markdown",
  });

  const title = page.getByLabel("Note title");
  await page.locator('[data-note-id="Original.markdown"]').click();
  await expect(title).toHaveValue("Original");

  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" EDITED");

  await title.fill("Renamed");
  await page.locator('[data-note-id="Other.markdown"]').click();

  await expect(title).toHaveValue("Other");
  await expect(page.locator('[data-note-id="Renamed.markdown"]')).toBeVisible();

  const files = await readVaultFiles(page);
  expect(files["Renamed.markdown"]).toBe("content of Original.markdown EDITED");
  expect(files["Other.markdown"]).toBe("content of Other.markdown");
});

test("pins survive Explorer move, Organize folder move, and rename", async ({ page }) => {
  await openVaultWithFiles(
    page,
    {
      "Original.markdown": "content of Original.markdown",
    },
    ["Archive"],
  );

  const title = page.getByLabel("Note title");
  await page.locator('[data-note-id="Original.markdown"]').click();
  await page.locator('[data-note-id="Original.markdown"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin note" }).click();
  await expect(page.locator('[data-pinned-note-id="Original.markdown"]')).toBeVisible();

  // Move into Archive via Organize Select dropdown.
  await page.getByLabel("Move to folder").click();
  await page.getByRole("option", { name: "Archive" }).click();
  await expect(page.locator('[data-pinned-note-id="Archive/Original.markdown"]')).toBeVisible();

  // Rename inside Archive.
  await title.fill("Renamed");
  await title.press("Enter");
  await expect(title).toHaveValue("Renamed");
  await expect(page.locator('[data-pinned-note-id="Archive/Renamed.markdown"]')).toBeVisible();

  // Move back to root via Explorer context menu.
  await page.locator('[data-note-id="Archive/Renamed.markdown"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to…" }).hover();
  await page.getByRole("menuitem", { name: "Unfiled" }).click();
  await expect(page.locator('[data-pinned-note-id="Renamed.markdown"]')).toBeVisible();
});

test("Escape cancels rename while Enter commits, and BOM + mixed LF/CRLF persist on edit", async ({ page }) => {
  await openVaultWithFiles(page, {
    "Mixed.md": "\uFEFF# Heading\r\n\r\nFirst paragraph\n\nSecond paragraph\r\n",
  });

  const title = page.getByLabel("Note title");
  await expect(title).toHaveValue("Mixed");

  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" EDITED");

  // Escape cancels rename while edits are still saved with BOM and mixed LF/CRLF intact.
  await title.fill("ShouldCancel");
  await title.press("Escape");
  await expect(title).toHaveValue("Mixed");
  // Reading throws while the app replaces the file. toPass retries that, expect.poll does not.
  await expect(async () => expect((await readVaultFiles(page))["Mixed.md"]).toContain("EDITED")).toPass({
    timeout: 5_000,
  });
  expect((await readVaultFiles(page))["Mixed.md"]).toBe(
    "\uFEFF# Heading\r\n\r\nFirst paragraph\n\nSecond paragraph EDITED\r\n",
  );

  // Enter commits rename and preserves raw bytes including BOM and mixed line endings.
  await title.fill("MixedRenamed");
  await title.press("Enter");
  await expect(title).toHaveValue("MixedRenamed");
  // The title updates optimistically. Wait for the workspace snapshot before reading the directory.
  await expect(page.locator('[data-note-id="MixedRenamed.md"]')).toBeVisible();
  expect((await readVaultFiles(page))["MixedRenamed.md"]).toBe(
    "\uFEFF# Heading\r\n\r\nFirst paragraph\n\nSecond paragraph EDITED\r\n",
  );
});

test("failing blur rename reports error and does not drop or corrupt target note", async ({ page }) => {
  await openVaultWithFiles(page, {
    "Original.markdown": "content of Original.markdown",
    "Other.markdown": "content of Other.markdown",
  });

  const title = page.getByLabel("Note title");
  await page.locator('[data-note-id="Original.markdown"]').click();
  await expect(title).toHaveValue("Original");

  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" EDITED");

  await title.fill("Other");
  await page.locator('[data-note-id="Other.markdown"]').click();

  await expect(page.getByRole("alert")).toContainText("That name is already in use.");
  await expect(title).toHaveValue("Original");
  const files = await readVaultFiles(page);
  expect(files["Original.markdown"]).toBe("content of Original.markdown EDITED");
  expect(files["Other.markdown"]).toBe("content of Other.markdown");
});

test("Escape restores the browser note title even after autosave", async ({ page }) => {
  await page.goto("/");
  const title = page.getByLabel("Note title");
  await title.fill("Original");
  await title.press("Enter");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await title.fill("Temporary");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await title.press("Escape");
  await expect(title).toHaveValue("Original");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue("Original");
});
