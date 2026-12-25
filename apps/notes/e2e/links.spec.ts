import { expect, test } from "@playwright/test";

test("reading links stay in Notes or open a separate tab", async ({ page, context }) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "External page" }));
  await page.goto("/");
  const initial = page.url();
  const upload = page.locator("aside input[type=file]");
  const file = (name: string, body: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(body) });
  await upload.setInputFiles([
    file("b.md", "Second note"),
    file("a.md", "[missing](no.md) [web](https://example.com/) [next](b.md)"),
  ]);
  await expect(page.getByLabel("Note title")).toHaveValue("a");
  await page.getByRole("button", { name: "Reading view", exact: true }).click();
  const article = page.getByRole("article");
  await article.getByText("missing").click();
  await expect(page.getByText("Cannot open this link in the current workspace.")).toBeVisible();
  const popup = context.waitForEvent("page");
  await article.getByText("web").click();
  const external = await popup;
  await expect(external).toHaveURL("https://example.com/");
  expect(await external.evaluate(() => window.opener === null)).toBe(true);
  await external.close();
  await article.getByText("next").click();
  await expect(article).toContainText("Second note");
  await expect(page).toHaveURL(initial);
});
