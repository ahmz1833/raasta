import { expect, test } from "@playwright/test";

for (const name of ["IRANSansX", "Parastoo"]) {
  test(`${name} loads on selection and both weights remain available offline`, async ({ page, context }) => {
    const requests: string[] = [];
    context.on("request", (request) => {
      if (request.url().includes(name + "-")) requests.push(request.url());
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
    await page.getByRole("option", { name, exact: true }).click();
    await normal.getByRole("button", { name: "Add built-in" }).click();
    const weights = () =>
      page.evaluate(
        (family) =>
          Array.from(document.fonts)
            .filter((face) => face.family === family && face.status === "loaded")
            .map((face) => face.weight)
            .sort(),
        "raasta-font-" + name.toLowerCase(),
      );
    await expect.poll(weights).toEqual(["400", "700"]);
    await context.setOffline(true);
    await page.reload();
    await expect.poll(weights).toEqual(["400", "700"]);
  });
}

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
  // Opening the list moves focus to its first font; keys pressed before that go to the picker.
  const first = page.getByRole("option", { name: "Roboto", exact: true });
  await picker.press("Enter");
  await expect(first).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await expect(add).toBeDisabled();
  await picker.press("ArrowDown");
  await expect(first).toBeFocused();
  await page.keyboard.press("o");
  await expect(page.getByRole("option", { name: "Open Sans", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toHaveText("Open Sans");
  await add.click();
  await expect(normal.getByRole("listitem").first()).toContainText("Open Sans");
  await expect(add).toBeDisabled();
});
