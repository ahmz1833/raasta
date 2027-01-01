import { expect, it } from "vitest";
import { findHeading, headingSlug } from "./headings.js";

it("builds GitHub-style heading anchors", () => {
  expect(headingSlug("Hello, World!")).toBe("hello-world");
  const match = (href: string, text: string) => findHeading([text], href, (h) => h);
  expect(match("#Hello-World", "Hello World")).toBe("Hello World");
  expect(match("#%D9%86%D8%B5%D8%A8", "نصب")).toBe("نصب");
  expect(match("#100%", "100")).toBeUndefined();
  expect(headingSlug("نصب و راه‌اندازی (سریع)")).toBe("نصب-و-راه‌اندازی-سریع");
});
