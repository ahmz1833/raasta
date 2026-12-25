import { expect, test } from "@playwright/test";

test("IRANSansX loads on selection and both weights remain available offline", async ({ page, context }) => {
  const requests: string[] = [];
  context.on("request", (request) => {
    if (request.url().includes("IRANSansX-")) requests.push(request.url());
  });
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Fonts" }).click();
  const normal = page.getByRole("region", { name: "Normal text" });
  expect(requests).toEqual([]);
  await normal.getByRole("combobox", { name: "Built-in font" }).click();
  await page.getByRole("option", { name: "IRANSansX", exact: true }).click();
  await normal.getByRole("button", { name: "Add built-in" }).click();
  const weights = () =>
    page.evaluate(() =>
      Array.from(document.fonts)
        .filter((face) => face.family === "raasta-font-iransansx" && face.status === "loaded")
        .map((face) => face.weight)
        .sort(),
    );
  await expect.poll(weights).toEqual(["400", "700"]);
  await context.setOffline(true);
  await page.reload();
  await expect.poll(weights).toEqual(["400", "700"]);
});

test("Vazir Code is the default monospace and English alternatives load on demand", async ({ page }) => {
  await page.goto("/");
  const loaded = (id: string) =>
    page.evaluate(
      (id) =>
        Array.from(document.fonts).filter((face) => face.family === `raasta-font-${id}` && face.status === "loaded")
          .length,
      id,
    );
  await expect.poll(() => loaded("vazir-code")).toBe(1);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Fonts" }).click();
  const normal = page.getByRole("region", { name: "Normal text" });
  for (const [id, label] of [
    ["roboto", "Roboto"],
    ["open-sans", "Open Sans"],
  ] as const) {
    expect(await loaded(id)).toBe(0);
    await normal.getByRole("combobox", { name: "Built-in font" }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
    await normal.getByRole("button", { name: "Add built-in" }).click();
    await expect.poll(() => loaded(id)).toBe(4);
    await expect(normal.getByRole("listitem").first()).toContainText(label);
  }
});

test("keyboard users can dismiss and choose a built-in font", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Fonts" }).click();
  const normal = page.getByRole("region", { name: "Normal text" });
  const picker = normal.getByRole("combobox", { name: "Built-in font" });
  const add = normal.getByRole("button", { name: "Add built-in" });
  await picker.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await expect(add).toBeDisabled();
  await picker.press("ArrowDown");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("r");
  await expect(page.getByRole("option", { name: "Roboto" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toHaveText("Roboto");
  await add.click();
  await expect(normal.getByRole("listitem").first()).toContainText("Roboto");
  await expect(add).toBeDisabled();
});
