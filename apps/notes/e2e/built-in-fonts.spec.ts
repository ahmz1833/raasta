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
  await normal.getByLabel("Built-in font").selectOption({ label: "IRANSansX" });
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
