import { fa } from "../src/i18n/fa";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const uploadFont = fileURLToPath(import.meta.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"));

test("nested folder tree, collapse, move and promote children", async ({ page }) => {
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  async function folder(name: string, parent?: string) {
    if (parent) {
      await button(parent).click({ button: "right" });
      await page.getByRole("menuitem", { name: "New subfolder" }).click();
    } else {
      await button("New folder").click();
    }
    await page.getByLabel("Folder name").fill(name);
    await page.getByLabel("Folder name").press("Enter");
    await expect(button(name)).toBeVisible();
  }
  await folder("Work");
  await folder("Docs", "Work");
  await folder("Project", "Docs");
  await button("New note").click();
  await page.getByLabel("Note title").fill("Outline");
  await expect(button("Outline")).toBeVisible();
  await expect(page.getByLabel("Note title")).toHaveValue("Outline");
  await expect(page.getByLabel("Move to folder")).toHaveText("Work / Docs / Project");
  await button("Work").click();
  await expect(button("Outline")).toBeHidden();
  await button("Work").click();
  await button("Docs").hover();
  await button("More actions for Docs").click();
  await page.getByRole("menuitem", { name: "Move to…" }).hover();
  await page.getByRole("menuitem", { name: "Root" }).click();
  await expect(page.getByLabel("Move to folder")).toHaveText("Docs / Project");
  await button("Docs").hover();
  await button("Docs").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete folder" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByLabel("Move to folder")).toHaveText("Project");
  await page.reload();
  await expect(button("Outline")).toBeVisible();
  await expect(page.getByLabel("Note title")).toHaveValue("Outline");
});

test("custom dark theme, fonts, Persian and layout persist", async ({ page, context }) => {
  const fontRequests: string[] = [];
  page.on("request", (request) => fontRequests.push(request.url()));
  await page.goto("/");
  await page.getByLabel("Note title").fill("Journal");
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Appearance" }).click();
  await dialog.getByText("Tokyo Night", { exact: true }).click();
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(26, 27, 38)");
  await dialog.getByText("Gruber Darker", { exact: true }).click();
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(24, 24, 24)");
  await dialog.getByText("Dracula", { exact: true }).click();
  await expect(page.locator(".rst-editor")).toHaveAttribute("data-theme", "dark");
  await dialog.getByText("New", { exact: true }).click();
  await dialog.getByLabel("Theme name").fill("Night sky");
  await dialog.getByLabel("Background hex").fill("161823");
  await dialog.getByText("Save", { exact: true }).click();
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(22, 24, 35)");
  await dialog.getByRole("tab", { name: "Fonts" }).click();
  const normal = dialog.getByRole("region", { name: "Normal text" });
  const mono = dialog.getByRole("region", { name: "Monospace" });
  const ready = (name: string) => new RegExp(`raasta-font-${name}.*raasta-font-vazirmatn`);
  await expect(page.locator(".ProseMirror")).toHaveCSS("font-family", ready("inter"));
  await expect(page.locator(".rst-editor")).toHaveCSS("--rst-font-mono", /^raasta-font-vazir-code,/);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  expect(fontRequests.some((url) => /\/assets\/fira-code-.*\.woff2$/.test(url))).toBe(false);

  for (const stack of [normal, mono]) {
    await stack.getByLabel("Upload font").setInputFiles(uploadFont);
    await expect(stack.getByRole("status")).toHaveText("Saved.");
    await expect(stack.getByRole("listitem").first()).toContainText("inter-latin-wght-normal");
  }
  await normal.getByRole("button", { name: "Move Inter up" }).click();
  await expect(normal.getByRole("listitem").first()).toContainText("Built-in");
  await mono.getByRole("combobox", { name: "Built-in font" }).click();
  await page.getByRole("option", { name: "Fira Code", exact: true }).click();
  await mono.getByRole("button", { name: "Add built-in" }).click();
  await expect(mono.getByRole("listitem").first()).toContainText("Fira Code");
  await mono.getByRole("button", { name: "Remove Vazir Code" }).click();
  await expect(mono.getByRole("list")).not.toContainText("Vazir Code");
  await dialog.getByRole("tab", { name: "General" }).click();
  await dialog.getByLabel("Language").click();
  await page.getByRole("option", { name: fa.language }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await dialog.getByLabel(fa.messages["Layout direction"]).click();
  await page.getByRole("option", { name: fa.messages["Left to right"] }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await dialog.getByLabel(fa.messages["Layout direction"]).click();
  await page.getByRole("option", { name: fa.messages["Automatic"] }).click();
  await dialog.getByLabel(fa.messages["Close settings"]).click();
  await expect(page.getByLabel(fa.messages["Note title"])).toHaveValue("Journal");
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".rst-editor")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".rst-editor")).toHaveCSS("background-color", "rgb(22, 24, 35)");
  await expect(page.locator(".ProseMirror")).toHaveCSS("font-family", ready("inter, raasta-font-[a-f0-9-]+"));
  await expect(page.locator(".rst-editor")).toHaveCSS(
    "--rst-font-mono",
    /^raasta-font-fira-code, raasta-font-[a-f0-9-]+,/,
  );
  await page.getByRole("button", { name: fa.messages["Reading view"] }).click();
  await expect(page.getByRole("article")).toHaveCSS("--rst-font-mono", /^raasta-font-fira-code,/);
});

test("mobile settings and Persian drawer fit the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("/");
  await page.getByLabel("Toggle notes").click();
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Language").click();
  await page.getByRole("option", { name: fa.language }).click();
  await dialog.getByRole("tab", { name: fa.messages["Appearance"] }).click();
  await dialog.getByText(fa.themes.newTheme, { exact: true }).click();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.getByLabel(fa.messages["Close settings"]).click();
  await page.getByLabel(fa.messages["Toggle notes"]).click();
  await page.getByRole("button", { name: fa.messages["New note"], exact: true }).click();
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByLabel(fa.messages["Note title"])).toBeVisible();
  expect(
    await page
      .locator("header")
      .first()
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("settings resize smoothly between tabs and respect reduced motion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
  const resize = async (tab: string) => {
    await dialog.evaluate((element) => {
      element.removeAttribute("data-resized");
      element.addEventListener(
        "transitionrun",
        (event) => {
          if ((event as TransitionEvent).propertyName === "height") element.setAttribute("data-resized", "true");
        },
        { signal: AbortSignal.timeout(2000) },
      );
    });
    await dialog.getByRole("tab", { name: tab }).click();
    await expect(dialog.getByRole("tabpanel", { name: tab })).toBeVisible();
  };
  const height = () => dialog.evaluate((el) => el.clientHeight);
  const initial = await height();
  await resize("Fonts");
  await expect(dialog).toHaveAttribute("data-resized", "true");
  await expect.poll(height).toBeGreaterThan(initial);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await resize("General");
  await expect.poll(height).toBe(initial);
  await expect(dialog).not.toHaveAttribute("data-resized", "true");
});

test("the sidebar mark and favicon follow system, preset and saved custom colors", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const icon = page.locator('[data-slot="sidebar-header"] img').first();
  const verify = async (accent: string, foreground: string) => {
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", accent);
    await expect(icon).toHaveAttribute("src", /^data:image\/svg\+xml,/);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", (await icon.getAttribute("src"))!);
    const colors = await icon.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const pixel = (x: number, y = 32) =>
        "#" +
        Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3), (c) => c.toString(16).padStart(2, "0")).join("");
      return [pixel(6), pixel(17), pixel(48, 16)];
    });
    expect(colors).toEqual([accent, foreground, accent]);
  };
  await verify("#215c4e", "#ffffff");
  await page.emulateMedia({ colorScheme: "dark" });
  await verify("#4eb092", "#0e1a16");
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Appearance" }).click();
  await dialog.getByText("Dracula", { exact: true }).click();
  await verify("#bd93f9", "#1b1c24");
  await dialog.getByText("New", { exact: true }).click();
  await dialog.getByLabel("Accent hex", { exact: true }).fill("ffbe70");
  await dialog.getByText("Save", { exact: true }).click();
  await verify("#ffbe70", "#1b1c24");
  await page.reload();
  await verify("#ffbe70", "#1b1c24");
});

test("Mermaid style persists and matches the reading view", async ({ page }) => {
  await page.goto("/");
  await page.locator("aside input[type=file]").setInputFiles({
    name: "Diagram.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("```mermaid\nflowchart LR\n A[Start] --> B[Finish]\n```"),
  });
  const visual = page.locator(".rst-mermaid-preview svg");
  await expect(visual).toContainText("Finish");
  const initial = await visual.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"));
  await page.getByRole("button", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Appearance" }).click();
  await dialog.getByLabel("Mermaid style").click();
  await page.getByRole("option", { name: "Classic", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect.poll(() => visual.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"))).not.toBe(initial);
  const classic = await visual.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"));
  await page.reload();
  await page.getByRole("button", { name: "Reading view", exact: true }).click();
  const reading = page.locator("article .rst-mermaid svg");
  await expect(reading).toContainText("Finish");
  expect(await reading.evaluate((el) => getComputedStyle(el).getPropertyValue("--_mb"))).toBe(classic);
});
