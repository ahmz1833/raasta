import { chmodSync, readFileSync } from "node:fs";
import { commit } from "./diffs.js";
import { expect, test, type Workbench } from "./harness.js";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** Color as the browser computes it, so that `var()` and hex values compare equal. */
const colors = (view: Awaited<ReturnType<Workbench["open"]>>) =>
  view.root.evaluate((root) => {
    const computed = (value: string) => {
      const probe = root.appendChild(document.createElement("i"));
      probe.style.color = value;
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    };
    const color = (selector: string) => getComputedStyle(root.querySelector(selector)!).color;
    return {
      kind: root.dataset.theme,
      background: getComputedStyle(root).backgroundColor === computed("var(--vscode-editor-background)"),
      link: color(".rst-content a") === computed("var(--vscode-textLink-foreground)"),
      inlineCode: color(".rst-content p code") === computed("var(--vscode-textPreformat-foreground)"),
      keyword: color(".rst-content .tok-keyword"),
    };
  });

test("the editor follows the VS Code theme while open", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "A [link](b.md) and `code`.\n\n```js\nreturn 1;\n```\n" } });
  const view = await bench.open("a.md");
  const matches = { background: true, link: true, inlineCode: true };
  await expect.poll(() => colors(view)).toEqual({ ...matches, kind: "dark", keyword: "rgb(197, 134, 192)" });
  await bench.configure("workbench.colorTheme", "Monokai");
  await expect.poll(() => colors(view)).toEqual({ ...matches, kind: "dark", keyword: "rgb(249, 38, 114)" });
  await bench.configure("workbench.colorTheme", "Default High Contrast Light");
  await expect.poll(() => colors(view)).toEqual({ ...matches, kind: "light", keyword: "rgb(181, 32, 13)" });
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

test("lines stay visible in a theme that hides its panel borders", async ({ openFolder }) => {
  const hidden = { "editor.background": "#1b1b1b", "panel.border": "#1b1b1b" };
  const bench = await openFolder({
    files: { "a.md": "a\n\n---\n\nb\n" },
    settings: { "workbench.colorCustomizations": hidden },
  });
  const view = await bench.open("a.md");
  const contrast = () =>
    view.frame.locator(".rst-content hr").evaluate((hr) => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const luminance = () => {
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255) ** 2.2);
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05;
      };
      const paint = (color: string) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return luminance();
      };
      const background = paint(getComputedStyle(hr.closest(".rst-editor")!).backgroundColor);
      return paint(getComputedStyle(hr).backgroundColor) / background;
    });
  // VS Code's own preview reaches about 1.6.
  await expect.poll(contrast).toBeGreaterThan(1.4);
});

test("the interface language follows its setting", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "text\n" } });
  const view = await bench.open("a.md");
  await expect(view.root).toHaveAttribute("dir", "ltr");
  await bench.configure("raasta.interfaceLanguage", "fa");
  await expect(view.root).toHaveAttribute("dir", "rtl");
});

test("zoom, spacing and fonts come from the settings, and the menu saves to them", async ({ openFolder }) => {
  const files = { "a.md": "# عنوان\n\nSome text here\n\n- one\n- two\n", "b.md": "Other text\n" };
  const bench = await openFolder({ files, settings: { "raasta.zoom": 150, "raasta.fontFamily": "Georgia" } });
  const setting = (name: string) =>
    bench.host((vscode, name) => vscode.workspace.getConfiguration("raasta").get<unknown>(name), name);
  await bench.open("b.md");
  const view = await bench.open("a.md");
  await view.setMode("wysiwyg");
  const text = () =>
    view.frame
      .locator(".ProseMirror p")
      .first()
      .evaluate((p) => {
        const { fontSize, lineHeight, fontFamily } = getComputedStyle(p);
        return {
          size: Math.round(parseFloat(fontSize)),
          spacing: +(parseFloat(lineHeight) / parseFloat(fontSize)).toFixed(2),
          font: fontFamily.split(",")[0],
        };
      });
  // 16px times 1.5, and the compact spacing that is the extension's default.
  await expect.poll(text).toMatchObject({ size: 24, font: "Georgia" });
  const compact = (await text()).spacing;

  await view.caret("text");
  await view.frame.locator(".rst-source-options-btn").dispatchEvent("click");
  await expect(view.frame.locator('[data-view="spacing-compact"]')).toHaveAttribute("aria-pressed", "true");
  for (let i = 0; i < 3; i++) await view.frame.locator('[data-view="zoom-out"]').dispatchEvent("click");
  await view.frame.locator('[data-view="spacing-relaxed"]').dispatchEvent("click");
  await expect.poll(() => setting("zoom")).toBe(120);
  await expect.poll(() => setting("lineSpacing")).toBe(1.2);
  await bench.page.waitForTimeout(500);
  // Saving must neither undo the choice nor close the menu.
  await expect(view.frame.locator('[data-view="zoom-out"]')).toBeVisible();
  expect(await text()).toMatchObject({ size: 19 });
  expect((await text()).spacing).toBeGreaterThan(compact);

  await bench.configure("raasta.zoom", 100);
  await expect.poll(text).toMatchObject({ size: 16 });
  const other = await bench.open("b.md");
  await expect.poll(() => other.root.evaluate((root) => root.style.getPropertyValue("--rst-line-spacing"))).toBe("1.2");
  expect(await bench.document("a.md")).toMatchObject({ dirty: false, version: 1 });
});

test("the line number side is saved where it is already set", async ({ openFolder }) => {
  const bench = await openFolder({
    files: { "a.md": "text\n", ".vscode/settings.json": '{ "raasta.lineNumberPosition": "right" }' },
    restart: true,
  });
  const view = await bench.open("a.md");
  await expect(view.frame.locator(".rst-source")).toHaveAttribute("data-line-number-position", "right");
  await view.frame.locator(".rst-source-options-btn").dispatchEvent("click");
  await view.frame.locator(".rst-menu-item", { hasText: "Line numbers · Left" }).dispatchEvent("click");
  await expect.poll(() => bench.read(".vscode/settings.json").toString()).toContain('"left"');
  await expect(view.frame.locator(".rst-source")).toHaveAttribute("data-line-number-position", "left");
});

test("changes in Git open as a text diff", async ({ openFolder }) => {
  const bench = await openFolder({
    files: { "a.md": "one\n" },
    before: commit,
  });
  bench.write("a.md", "two\n");
  await expect(async () => {
    await bench.host(
      (vscode, path) => vscode.commands.executeCommand("git.openChange", vscode.Uri.file(path)),
      bench.path("a.md"),
    );
    expect(await bench.tab()).toBe("text diff");
  }).toPass({ timeout: 20_000 });
});

test("links open workspace files, and nothing outside it", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "a.md": "[good](docs/b.md) [bad](../../../etc/hostname) [cmd](command:workbench.action.closeWindow)\n",
      "docs/b.md": "# B\n",
    },
  });
  const view = await bench.open("a.md");
  await view.frame.locator(".rst-content a", { hasText: "bad" }).dispatchEvent("click");
  await expect(bench.page.locator(".notification-list-item-message").first()).toContainText("can't open this link");
  // A command link may already lose its address in the preview.
  await view.frame.locator(".rst-content", { hasText: "cmd" }).getByText("cmd").first().dispatchEvent("click");
  expect(await bench.tabCount()).toBe(1);
  await view.frame.locator(".rst-content a", { hasText: "good" }).dispatchEvent("click");
  await expect.poll(() => bench.document("docs/b.md")).toMatchObject({ text: "# B\n" });
  expect(await bench.tabCount()).toBe(2);
});

for (const mode of ["split", "visual", "source"])
  test(`links scroll to a heading of another file in ${mode} mode`, async ({ openFolder }) => {
    const parts = (name: string) => Array.from({ length: 80 }, (_, i) => `## ${name} ${i + 1}\n\nText\n`).join("\n");
    const bench = await openFolder({
      files: {
        "a.md": "[first](b.md#part-60) [second](b.md#بخش-۲)\n",
        "b.md": `${parts("Part")}\n## بخش ۲\n\n${parts("More")}`,
      },
      settings: { "raasta.startMode": mode },
    });
    const a = await bench.open("a.md");
    // Source mode has no links to click.
    const follow = async (name: string) => {
      await bench.open("a.md");
      await a.setMode("split");
      await a.frame.locator(".rst-content a", { hasText: name }).dispatchEvent("click");
      await expect.poll(async () => (await bench.view()).frame === a.frame).toBe(false);
      return bench.view();
    };
    const top = (view: typeof a, heading: string) =>
      view.frame
        .locator(mode === "visual" ? ".ProseMirror h2" : ".cm-line")
        .filter({ hasText: new RegExp(`^(## )?${heading}$`) })
        .evaluate((el) => Math.abs(el.getBoundingClientRect().top));
    const b = await follow("first");
    await expect.poll(() => top(b, "Part 60")).toBeLessThan(150);
    expect((await follow("second")).frame).toBe(b.frame);
    await expect.poll(() => top(b, "بخش ۲")).toBeLessThan(150);
  });

test("local images show, pasted ones are saved next to the document, and the CSP holds", async ({ openFolder }) => {
  const bench = await openFolder({
    files: { "docs/a.md": "![pixel](../img/p.png)\n\n$x^2$\n\nEnd\n", "img/p.png": PIXEL, "docs/shot.png": PIXEL },
  });
  const refused: string[] = [];
  bench.page.on("console", (m) => void (/Content Security Policy/i.test(m.text()) && refused.push(m.text())));
  const view = await bench.open("docs/a.md");
  await expect
    .poll(() =>
      view.frame
        .locator(".rst-content img")
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(1);
  await view.setMode("wysiwyg");
  await expect
    .poll(() =>
      view.frame
        .locator(".ProseMirror img[src]")
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(1);
  await view.caret("End", "after");
  await view.frame.locator(".ProseMirror").evaluate(
    (surface, bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "shot.png", { type: "image/png" }));
      surface.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    [...PIXEL],
  );
  await expect.poll(async () => (await bench.document("docs/a.md"))!.text).toMatch(/\]\((\.\/)?shot-\d\.png\)/);
  const name = /shot-\d\.png/.exec((await bench.document("docs/a.md"))!.text)![0];
  expect(readFileSync(bench.path(`docs/${name}`))).toEqual(PIXEL);
  await expect
    .poll(() =>
      view.frame
        .locator(".ProseMirror img[src]")
        .last()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(1);
  expect(refused).toEqual([]);
  // The listener does hear a violation.
  await view.frame.evaluate(
    () =>
      void document.body.appendChild(
        Object.assign(document.createElement("script"), { textContent: "window.ran = 1" }),
      ),
  );
  await expect.poll(() => refused.length).toBeGreaterThan(0);
  expect(await view.frame.evaluate(() => "ran" in window)).toBe(false);
});

test("the text editor and Raasta replace each other in the same tab", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "text\n" } });
  const view = await bench.open("a.md");
  await view.caret("text");
  await bench.page.keyboard.type("new ");
  await bench.command("raasta.openInTextEditor");
  await expect.poll(() => bench.tab()).toBe("text");
  expect(await bench.tabCount()).toBe(1);
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: "new text\n", dirty: true });
  await bench.command("raasta.openInRaasta");
  await expect.poll(() => bench.tab()).toBe("raasta.editor");
  await expect.poll(() => bench.tabCount()).toBe(1);
  await expect.poll(() => bench.document("a.md")).toMatchObject({ text: "new text\n", dirty: true });
});

for (const [name, settings] of [
  ["locked", { "files.readonlyFromPermissions": true }],
  ["listed", { "files.readonlyInclude": { "**/a.md": true } }],
] as const)
  test(`a file that VS Code treats as read-only cannot be edited (${name})`, async ({ openFolder }) => {
    const before = (dir: string) => chmodSync(`${dir}/a.md`, name === "locked" ? 0o444 : 0o644);
    const bench = await openFolder({ files: { "a.md": "text\n", "b.md": "text\n" }, settings, before });
    const editable = async (file: string) =>
      (await bench.open(file)).frame.locator(".cm-content").getAttribute("contenteditable");
    await expect.poll(() => editable("a.md")).toBe("false");
    await expect.poll(() => editable("b.md")).toBe("true");
  });

test("Raasta's shortcuts do not reach VS Code, and VS Code's own do", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "some word here\n" } });
  const view = await bench.open("a.md");
  await view.setMode("wysiwyg");
  await view.caret("word");
  const sideBar = bench.page.locator(".part.sidebar");
  await expect(sideBar).toBeVisible();
  for (let i = 0; i < 4; i++) await bench.page.keyboard.press("Shift+ArrowRight");
  await bench.page.keyboard.press("Control+b");
  await expect.poll(async () => (await bench.document("a.md"))!.text).toBe("some **word** here\n");
  await bench.page.waitForTimeout(300);
  await expect(sideBar).toBeVisible();
  await bench.page.keyboard.press("Control+Shift+p");
  await expect(bench.page.locator(".quick-input-widget")).toBeVisible();
});

test("a large file opens in the text editor", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "a line of text\n".repeat(40_000) } });
  const minor = await bench.host((vscode) => Number(vscode.version.split(".")[1]));
  test.skip(minor < 150, "VS Code honors maxFileSize since 1.150");
  await bench.host(
    async (vscode, path) => void (await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(path))),
    bench.path("a.md"),
  );
  await expect.poll(() => bench.tab()).toBe("text");
});

test("an untrusted workspace can be edited, and code in MDX never runs", async ({ openFolder }) => {
  const bench = await openFolder({
    files: {
      "a.mdx":
        'export const x = (globalThis.ran = 1);\n\n{(globalThis.ran = 2)}\n\n<img src="x" onError="globalThis.ran = 3" />\n\nEnd\n',
    },
    settings: { "security.workspace.trust.enabled": true, "security.workspace.trust.startupPrompt": "never" },
    restart: true,
  });
  expect(await bench.host((vscode) => vscode.workspace.isTrusted)).toBe(false);
  const view = await bench.open("a.mdx");
  for (const mode of ["wysiwyg", "split"] as const) {
    await view.setMode(mode);
    await bench.page.waitForTimeout(400);
  }
  expect(await view.frame.evaluate(() => "ran" in window)).toBe(false);
  await view.caret("End", "after");
  await bench.page.keyboard.type("!");
  await expect.poll(async () => (await bench.document("a.mdx"))!.text).toContain("End!");
});

test("the bars and line numbers do not take the color of pop-ups", async ({ openFolder }) => {
  const bench = await openFolder({
    files: { "a.md": "one\n" },
    settings: {
      "workbench.colorCustomizations": {
        "editor.background": "#101010",
        "editorGutter.background": "#202020",
        "editorWidget.background": "#ff0000",
      },
    },
  });
  const view = await bench.open("a.md");
  await view.setMode("split");
  const backgrounds = await view.frame.evaluate(() =>
    [".rst-toolbar", ".rst-statusbar", ".cm-gutters"].map((selector) => {
      const style = getComputedStyle(document.querySelector(selector)!);
      return style.backgroundImage === "none" ? style.backgroundColor : style.backgroundImage;
    }),
  );
  expect(backgrounds).toEqual([
    "rgb(16, 16, 16)",
    "rgb(16, 16, 16)",
    "linear-gradient(rgb(32, 32, 32), rgb(32, 32, 32))",
  ]);
});

test("Ctrl+F and Ctrl+H open Raasta's box only, which can replace", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "a.md": "one two one\n" } });
  const view = await bench.open("a.md");
  const builtIn = bench.page.locator(".simple-find-part.visible");
  await view.frame.locator(".rst-engine-host [contenteditable]").first().click();
  await bench.page.keyboard.press("Control+f");
  await bench.page.keyboard.type("one");
  const box = view.frame.locator(".rst-find");
  await expect(box.locator(".rst-find-count")).toHaveText(/ of 2$/);
  await bench.page.keyboard.press("Control+h");
  await bench.page.keyboard.type("1");
  await bench.page.keyboard.press("Control+Alt+Enter");
  await expect.poll(async () => (await bench.document("a.md"))?.text).toBe("1 two 1\n");
  await expect(builtIn).toHaveCount(0);
  await bench.page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  // A tab that was just opened has no caret in the text.
  await view.frame.evaluate(() => (document.activeElement as HTMLElement).blur());
  await bench.page.keyboard.press("Control+f");
  await expect(box).toBeVisible();
  const showFind = () =>
    bench.host(async (vscode) => void (await vscode.commands.executeCommand("editor.action.webvieweditor.showFind")));
  await showFind();
  await expect(builtIn).toHaveCount(0);
  // The preview has no box of its own.
  await bench.command("raasta.openPreview");
  await expect((await bench.view()).root).toHaveClass("raasta-preview");
  await showFind();
  await expect(builtIn).toHaveCount(1);
});

test("visual outline follows its setting, leaves the text clear and keeps edits intact", async ({ openFolder }) => {
  const bench = await openFolder({ files: { "guide.md": "# Guide\n\n## my_func\n\nBody\n" } });
  const view = await bench.open("guide.md");
  const outline = view.frame.locator(".rst-outline");
  await view.setMode("wysiwyg");
  await expect(outline).toBeHidden();
  await bench.configure("raasta.wysiwyg.showOutline", true);
  await expect(outline).toBeVisible();
  const panel = (await outline.boundingBox())!;
  const surface = (await view.frame.locator(".rst-wysiwyg").boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(surface.x + surface.width);
  await outline.getByText("my_func").click();
  await expect.poll(() => view.caretText()).toBe("|my_func");
  await bench.page.keyboard.type("A ");
  await expect(outline.getByText("A my_func")).toBeVisible();
  await outline.locator(".rst-outline-toggle").click();
  await bench.configure("raasta.spellcheck", true);
  await expect(outline.locator("nav")).toBeHidden();
  await view.setMode("split");
  await expect(outline).toBeHidden();
  await view.setMode("wysiwyg");
  await expect(outline).toBeVisible();
  await bench.configure("raasta.wysiwyg.showOutline", false);
  await expect(outline).toBeHidden();
  expect((await bench.document("guide.md"))!.text).toContain("## A my_func");
});
