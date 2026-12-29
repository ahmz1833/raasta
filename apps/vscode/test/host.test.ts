import { describe, expect, it } from "vitest";
import { imageFileName, markdownPath, numbered } from "../src/host/images.js";
import { resolveLink } from "../src/host/links.js";
import { MAX_IMAGE_BYTES, parseWebviewMessage } from "../src/shared/protocol.js";
import { headingSlug, imageUrl, linkAnchor } from "../src/webview/paths.js";

const context = { documentPath: "/work/docs/guide.md", workspacePath: "/work", roots: ["/work", "/work/docs"] };

describe("links", () => {
  it.each([
    ["other.md", "/work/docs/other.md", ""],
    ["other.md#", "/work/docs/other.md", ""],
    ["./a%20b.md#part", "/work/docs/a b.md", "#part"],
    ["../README.md?x", "/work/README.md", ""],
    ["../README.md?x#a#b", "/work/README.md", "#a#b"],
    ["/docs/راهنما.md#%D8%A8%D8%AE%D8%B4", "/work/docs/راهنما.md", "#%D8%A8%D8%AE%D8%B4"],
    ["100%.md", "/work/docs/100%.md", ""],
  ])("opens %s inside the workspace", (href, path, anchor) =>
    expect(resolveLink(href, context)).toEqual({ kind: "file", path, anchor }),
  );

  it.each(["https://example.com/a", "mailto:a@example.com", "//example.com/a"])("sends %s to the browser", (href) =>
    expect(resolveLink(href, context).kind).toBe("external"),
  );

  it.each([
    "../../etc/passwd",
    "%2e%2e/%2e%2e/etc/passwd",
    "../../etc/passwd#part",
    "/../../etc/passwd",
    "/../work-other/file",
    "..\\..\\secret",
    "file:///etc/passwd",
    "command:workbench.action.quit",
    "vscode://file/etc/passwd",
    "javascript:alert(1)",
    "data:text/html,x",
    "C:\\Windows\\a.exe",
    "java\nscript:alert(1)",
    "#only-anchor",
    "",
  ])("refuses %j", (href) => expect(resolveLink(href, context)).toEqual({ kind: "refused" }));

  it("has no root for absolute paths outside a workspace", () => {
    const single = { documentPath: "/home/me/a.md", workspacePath: null, roots: ["/home/me"] };
    expect(resolveLink("/etc/passwd", single)).toEqual({ kind: "refused" });
    expect(resolveLink("b.md", single)).toEqual({ kind: "file", path: "/home/me/b.md", anchor: "" });
  });
});

describe("images", () => {
  it.each([
    ["عکس من.PNG", "image/png", "عکس-من.png"],
    ["../../evil.png", "image/png", "evil.png"],
    ["C:\\x\\photo.jpeg", "image/jpeg", "photo.jpeg"],
    ["page.html", "image/png", "page.png"],
    ["a<b>:c?.webp", "image/webp", "abc.webp"],
    ["con.png", "image/png", "image.png"],
    ["", "image/gif", "image.gif"],
  ])("names %j", (name, mime, expected) => expect(imageFileName(name, mime)).toBe(expected));

  it("saves nothing but images", () => {
    for (const mime of ["text/html", "application/x-sh", ""]) expect(imageFileName("a.png", mime)).toBeNull();
  });

  it("numbers duplicates and writes a safe Markdown path", () => {
    expect([0, 1, 2].map((n) => numbered("a.b.png", n))).toEqual(["a.b.png", "a.b-1.png", "a.b-2.png"]);
    expect(markdownPath("عکس (1) 50%.png")).toBe("عکس%20%281%29%2050%25.png");
  });

  it("resolves addresses for the webview", () => {
    const url = (src: string) => imageUrl(src, "https://host/work/docs", "https://host/work/");
    expect(url("a b.png")).toBe("https://host/work/docs/a%20b.png");
    expect(url("a%20b.png")).toBe("https://host/work/docs/a%20b.png");
    expect(url("../img/x.png")).toBe("https://host/work/docs/../img/x.png");
    expect(url("/img/عکس.png")).toBe(`https://host/work/img/${encodeURIComponent("عکس.png")}`);
    expect(url("https://example.com/x.png")).toBe("https://example.com/x.png");
    expect(url("data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
  });
});

describe("webview messages", () => {
  it("rebuilds known messages from known fields", () => {
    expect(parseWebviewMessage({ type: "history", command: "undo", extra: 1 })).toEqual({
      type: "history",
      command: "undo",
    });
    expect(parseWebviewMessage({ type: "push", id: 1, version: 2, changes: [3] })).toEqual({
      type: "push",
      id: 1,
      version: 2,
      changes: [3],
    });
  });

  it.each([
    null,
    "undo",
    { type: "exec", command: "rm" },
    { type: "history", command: "workbench.action.quit" },
    { type: "push", id: -1, version: 0, changes: [] },
    { type: "push", id: 1, version: 0, changes: "x" },
    { type: "openLink", href: 5 },
    { type: "openLink", href: "x".repeat(10_000) },
    { type: "saveImage", id: 1, name: "a.png", mime: "image/png", data: "AAAA" },
    { type: "saveImage", id: 1, name: "a.png", mime: "image/png", data: new Uint8Array(MAX_IMAGE_BYTES + 1) },
  ])("ignores %#", (raw) => expect(parseWebviewMessage(raw)).toBeNull());
});

it("builds GitHub-style heading anchors", () => {
  expect(headingSlug("Hello, World!")).toBe("hello-world");
  expect(linkAnchor("#Hello-World")).toBe("hello-world");
  expect(linkAnchor("#%D9%86%D8%B5%D8%A8")).toBe("نصب");
  expect(linkAnchor("#100%")).toBe("100%");
  expect(headingSlug("نصب و راه‌اندازی (سریع)")).toBe("نصب-و-راه‌اندازی-سریع");
});
