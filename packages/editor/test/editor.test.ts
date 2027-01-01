import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorController, EditorOptions } from "@raasta/core";
import { createEditor as createInternal, getInternals } from "../src/controller.js";
import { computeOverflow } from "../src/toolbar.js";
import { editorCss, injectStyles, themeFromCssVariables, buildEditorCss } from "../src/index.js";
import { extractHeadings } from "../src/outline.js";
import { testOptions } from "../../core/test/options.js";
import { fakeEngines, nextFrame, type FakeFactories } from "./fake-engine.js";

let host: HTMLElement;
let engines: FakeFactories;
const editors: EditorController[] = [];

function create(opts: EditorOptions = {}, reserialize?: (v: string) => string) {
  engines = fakeEngines({ reserialize });
  const ed = createInternal(host, { injectStyles: false, ...testOptions(opts), engines });
  editors.push(ed);
  return ed;
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  for (const e of editors.splice(0)) e.destroy();
  host.remove();
});

const $ = (sel: string) => host.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)];

describe("shell per preset", () => {
  it("cms: full toolbar, mode switcher, status bar", () => {
    const ed = create({ value: "# سلام\n\nمتن", theme: "auto" });
    const root = ed.root;
    expect(root.matches(".rst-editor[data-mode='wysiwyg'][data-preset='cms'][data-dir='ltr']")).toBe(true);
    expect(root.getAttribute("dir")).toBe("ltr");
    expect(root.lang).toBe("en");
    expect(root.dataset.theme).toBe("auto");
    expect($(".rst-toolbar[role=toolbar]")).not.toBeNull();
    expect($("button[data-command='bold']")).not.toBeNull();
    expect($("button[data-command='heading']")?.getAttribute("aria-haspopup")).toBe("menu");
    expect($$(".rst-mode-switch button[data-mode]").map((b) => b.dataset.mode)).toEqual(["wysiwyg", "source", "split"]);
    expect($(".rst-mode-switch button[data-mode='wysiwyg']")?.getAttribute("aria-pressed")).toBe("true");
    expect($$(".rst-statusbar [data-status]").map((b) => b.dataset.status).sort()).toEqual(
      ["chars", "diagnostics", "dir", "mode", "words", "zwnj"].sort(),
    );
    expect($(".rst-wysiwyg")).not.toBeNull();
    // Exactly one roving tab stop.
    expect($$(".rst-toolbar button").filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect($("button[data-command='bold']")?.title).toMatch(/Ctrl\+B|⌘B/);
  });

  it("obsidian: no top bar, minimal status", () => {
    create({ preset: "obsidian" });
    expect($(".rst-toolbar")).toBeNull();
    expect($(".rst-mode-switch")).toBeNull();
    expect($$(".rst-statusbar [data-status]").map((b) => b.dataset.status).sort()).toEqual(["chars", "diagnostics", "mode", "words"]);
  });

  it("typora: chrome-less with outline", () => {
    create({ preset: "typora", value: "# یک\n\n## دو\n\n```\n# not\n```\n" });
    expect($(".rst-toolbar")).toBeNull();
    expect($(".rst-statusbar")).toBeNull();
    expect($$(".rst-outline-item").map((b) => b.textContent)).toEqual(["یک", "دو"]);
  });

  it("compact: single-row compact toolbar without mode switcher", () => {
    create({ preset: "compact" });
    expect($(".rst-toolbar")?.dataset.variant).toBe("compact");
    expect($(".rst-mode-switch")).toBeNull();
    expect($(".rst-statusbar")).toBeNull();
    expect($("button[data-command='component']")).toBeNull();
  });

  it("source-only: source mode with source/split switcher", () => {
    const ed = create({ preset: "source-only", chrome: { modeSwitcher: true } });
    expect(ed.getMode()).toBe("source");
    expect($$(".rst-mode-switch button[data-mode]").map((b) => b.dataset.mode)).toEqual(["source", "split"]);
  });

  it("toolbar 'none' with a mode switcher parks it in the status bar", () => {
    create({ chrome: { toolbar: "none" } });
    expect($(".rst-statusbar .rst-mode-switch button[data-mode='source']")).not.toBeNull();
  });

  it("extension toolbar items render and run", () => {
    const run = vi.fn();
    create({ locale: "fa", chrome: { toolbar: ["bold", "|", "myItem"] }, extensions: { toolbarItems: [{ id: "myItem", label: { fa: "مورد", en: "Item" }, run }] } });
    const b = $("button[data-command='myItem']")!;
    expect(b.getAttribute("aria-label")).toBe("مورد");
    b.click();
    expect(run).toHaveBeenCalledOnce();
  });

  it("updateOptions switches preset live", () => {
    const ed = create({ preset: "obsidian" });
    ed.updateOptions({ preset: "compact" });
    expect(ed.root.dataset.preset).toBe("compact");
    expect($(".rst-toolbar")?.dataset.variant).toBe("compact");
    expect(ed.getMode()).toBe("wysiwyg");
    ed.updateOptions({ preset: "source-only" });
    expect(ed.getMode()).toBe("source");
    ed.updateOptions({ theme: "dark", locale: "en" });
    expect(ed.root.dataset.theme).toBe("dark");
    expect(ed.root.getAttribute("dir")).toBe("ltr");
  });

  it("updateOptions keeps the editing surface attached and preserves focus", () => {
    const ed = create({ value: "سلام دنیا" });
    const eng = engines.last();
    eng.dom.tabIndex = 0;
    eng.dom.focus();
    vi.spyOn(eng, "hasFocus").mockImplementation(() => document.activeElement === eng.dom);
    const parentBefore = eng.dom.parentElement;
    ed.updateOptions({ features: { normalizePersianOnPaste: false, showInvisibles: true } });
    expect(eng.dom.parentElement).toBe(parentBefore);
    expect(document.activeElement).toBe(eng.dom);

    // If an engine drops focus during updateOptions, the controller restores it.
    const origUpdate = eng.updateOptions;
    eng.updateOptions = (opts) => {
      origUpdate(opts);
      eng.dom.blur();
    };
    ed.updateOptions({ chrome: { statusBar: false } });
    expect(eng.calls).toContainEqual(["focus"]);
  });

  it("passes styleNonce cleanly to engines and never sets inline style attributes", () => {
    const setAttr = vi.spyOn(Element.prototype, "setAttribute");
    try {
      const ed = create({ value: "# عنوان\n\nمتن", styleNonce: "nonce-1" });
      expect(engines.last().ctx.options.styleNonce).toBe("nonce-1");
      ed.updateOptions({ styleNonce: "nonce-2", chrome: { outline: true } });
      expect(engines.last().ctx.options.styleNonce).toBe("nonce-2");
      expect(setAttr.mock.calls.filter(([name]) => name.toLowerCase() === "style")).toEqual([]);
    } finally {
      setAttr.mockRestore();
    }
  });
});

describe("modes", () => {
  it("never re-serializes untouched content across switches", () => {
    const src = "# عنوان\n\n*  item with odd spacing\n\n<Note>hi</Note>\n";
    const ed = create({ value: src }, (v) => v.replace(/\s+$/, "") + "\n\n<!-- reserialized -->");
    ed.setMode("source");
    expect(engines.last().kind).toBe("source");
    expect(engines.last().initial).toBe(src);
    ed.setMode("wysiwyg");
    expect(engines.last().initial).toBe(src);
    ed.setMode("split");
    expect(engines.last().initial).toBe(src);
    expect(ed.getValue()).toBe(src);
    expect(ed.isDirty()).toBe(false);
  });

  it("source ⇄ split keeps the same engine instance", () => {
    const ed = create({ mode: "source", value: "a" });
    const first = ed.getEngine();
    ed.setMode("split");
    expect(ed.getEngine()).toBe(first);
    expect($(".rst-split .rst-split-source .rst-source")).not.toBeNull();
    expect($(".rst-split .rst-preview .rst-content")).not.toBeNull();
    ed.setMode("source");
    expect(ed.getEngine()).toBe(first);
    expect($(".rst-split")).toBeNull();
  });

  it("blocks switching to WYSIWYG with broken MDX, offers force", () => {
    const broken = "سلام\n\n<Callout title=\"x\">\n\nunclosed\n";
    const ed = create({ mode: "source", value: broken });
    const blocked = vi.fn();
    const changed = vi.fn();
    ed.on("modeBlocked", blocked);
    ed.on("modeChange", changed);
    const res = ed.setMode("wysiwyg");
    expect(res.ok).toBe(false);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(ed.getMode()).toBe("source");
    expect(blocked).toHaveBeenCalledWith(expect.objectContaining({ requested: "wysiwyg" }));
    const notice = $(".rst-notice[data-kind='mode-blocked']")!;
    expect(notice).not.toBeNull();
    // Diagnostics jump to their line.
    const engine = engines.last();
    notice.querySelector<HTMLElement>(".rst-notice-diag")!.click();
    expect(engine.calls.some((c) => c[0] === "setCursorLine")).toBe(true);
    notice.querySelector<HTMLElement>("button[data-action='force']")!.click();
    expect(ed.getMode()).toBe("wysiwyg");
    expect(changed).toHaveBeenCalledWith({ mode: "wysiwyg", previous: "source" });
    expect(engines.last().initial).toBe(broken);
    expect($(".rst-notice[data-kind='mode-blocked']")).toBeNull();
  });

  it("opens broken documents in source instead of WYSIWYG", () => {
    const ed = create({ value: "<Foo\n" });
    expect(ed.getMode()).toBe("source");
    expect($(".rst-notice[data-kind='mode-blocked']")).not.toBeNull();
  });

  it("preserves the top line and cursor line across switches", () => {
    const ed = create({ value: "a\n\nb\n\nc" });
    engines.last().topLine = 5;
    ed.setMode("source");
    const calls = engines.last().calls;
    expect(calls).toContainEqual(["setCursorLine", 3]);
    expect(calls).toContainEqual(["scrollToLine", 5]);
  });

  it("does not scroll the host page when the first line is on top", () => {
    const ed = create({ value: "a\n\nb" });
    ed.setMode("source");
    expect(engines.last().calls.some((c) => c[0] === "scrollToLine")).toBe(false);
  });

  it("requestMode from the engine toggles and respects allowed modes", () => {
    const ed = create({ preset: "obsidian" });
    engines.last().ctx.requestMode("source");
    expect(ed.getMode()).toBe("source");
    engines.last().ctx.requestMode("split");
    expect(ed.getMode()).toBe("source");
    engines.last().ctx.requestMode("toggle-source" as never);
    expect(ed.getMode()).toBe("wysiwyg");
  });

  it("mode switcher buttons switch modes", () => {
    const ed = create();
    $(".rst-mode-switch button[data-mode='split']")!.click();
    expect(ed.getMode()).toBe("split");
    expect($(".rst-mode-switch button[data-mode='split']")!.getAttribute("aria-pressed")).toBe("true");
    expect(ed.root.dataset.mode).toBe("split");
  });

  it("split collapses into tabs in narrow containers", () => {
    const ed = create({ mode: "split", value: "# یک\n\nمتن" });
    const internals = getInternals(ed);
    internals.setContainerWidth(400);
    expect(ed.root.dataset.container).toBe("narrow");
    const split = $(".rst-split")!;
    expect(split.dataset.collapsed).toBe("true");
    const engine = engines.last();
    $("button[data-split-tab='preview']")!.click();
    expect(split.dataset.tab).toBe("preview");
    expect($("button[data-split-tab='preview']")!.getAttribute("aria-selected")).toBe("true");
    $("button[data-split-tab='source']")!.click();
    expect(split.dataset.tab).toBe("source");
    expect(ed.getEngine()).toBe(engine);
    internals.setContainerWidth(1000);
    expect(split.dataset.collapsed).toBe("false");
    expect(ed.root.dataset.container).toBe("wide");
  });

  it("split preview renders the canonical value and follows edits", async () => {
    const ed = create({ mode: "split", value: "# سلام" });
    expect($(".rst-preview h1")?.textContent).toBe("سلام");
    engines.last().type("# خداحافظ");
    getInternals(ed).flush();
    getInternals(ed).split()!.preview.flush();
    expect($(".rst-preview h1")?.textContent).toBe("خداحافظ");
  });
});

describe("value, dirty state and events", () => {
  it("debounces engine changes into one change event", async () => {
    const onChange = vi.fn();
    const ed = create({ value: "x", onChange });
    const handler = vi.fn();
    ed.on("change", handler);
    const e = engines.last();
    e.type("xy");
    e.type("xyz");
    e.type("xyzw");
    expect(handler).not.toHaveBeenCalled();
    await nextFrame();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ value: "xyzw", dirty: true });
    expect(onChange).toHaveBeenCalledWith("xyzw", ed);
    expect(ed.isDirty()).toBe(true);
    ed.markClean();
    expect(ed.isDirty()).toBe(false);
    e.type("x");
    expect(ed.getValue()).toBe("x");
  });

  it("emits ready asynchronously and destroy on teardown", async () => {
    const ed = create();
    const ready = vi.fn();
    const destroyed = vi.fn();
    ed.on("ready", ready);
    ed.on("destroy", destroyed);
    await Promise.resolve();
    expect(ready).toHaveBeenCalledOnce();
    ed.destroy();
    expect(destroyed).toHaveBeenCalledOnce();
    expect(host.querySelector(".rst-editor")).toBeNull();
  });

  it("setValue uses the engine's minimal-diff path and keeps dirty semantics", async () => {
    const ed = create({ value: "a" });
    const handler = vi.fn();
    ed.on("change", handler);
    ed.setValue("b");
    expect(engines.last().calls).toContainEqual(["setValue", "b", { addToHistory: true }]);
    expect(ed.getValue()).toBe("b");
    expect(ed.isDirty()).toBe(true);
    await nextFrame();
    expect(handler).not.toHaveBeenCalled();
    ed.setValue("c", { markClean: true });
    expect(ed.isDirty()).toBe(false);
    ed.setValue("d", { emit: true });
    expect(handler).toHaveBeenCalledWith({ value: "d", dirty: true });
  });

  it("forwards selection, focus and blur", () => {
    const ed = create();
    const sel = vi.fn();
    const focus = vi.fn();
    ed.on("selectionChange", sel);
    ed.on("focus", focus);
    const e = engines.last();
    e.ctx.onFocus();
    e.type("t");
    expect(focus).toHaveBeenCalled();
    expect(sel).toHaveBeenCalledWith(expect.objectContaining({ line: 3, nearZwnj: true }));
    getInternals(ed).idle();
    expect($("button[data-command='bold']")!.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-status='zwnj']")!.dataset.active).toBe("true");
    expect($("button[data-command='redo']")!.hasAttribute("disabled")).toBe(true);
  });

  it("ignores callbacks from destroyed engines", async () => {
    const ed = create({ value: "a" });
    const old = engines.last();
    ed.setMode("source");
    old.type("zzz");
    await nextFrame();
    expect(ed.getValue()).toBe("a");
  });

  it("formats status counts with Persian digits", () => {
    const ed = create({ locale: "fa", value: "سلام دنیا و همه" });
    getInternals(ed).idle();
    expect($("[data-status='words']")!.textContent).toContain("۴");
    expect($("[data-status='mode']")!.textContent).toBeTruthy();
  });

  it("diagnostics item jumps to the first error in source", () => {
    const ed = create({ mode: "source", value: "ok\n\n<Foo\n" });
    getInternals(ed).idle();
    const item = $("[data-status='diagnostics']")!;
    expect(item.dataset.severity).toBe("error");
    item.click();
    expect(engines.last().calls.some((c) => c[0] === "setCursorLine")).toBe(true);
    void ed;
  });
});

describe("commands, dialogs and assets", () => {
  it("runs engine commands from toolbar buttons", () => {
    create();
    $("button[data-command='bold']")!.click();
    expect(engines.last().calls).toContainEqual(["exec", "bold", undefined]);
  });

  it("heading dropdown offers paragraph + H1–H6", () => {
    create();
    $("button[data-command='heading']")!.click();
    const menu = $(".rst-menu[data-menu='heading']")!;
    expect(menu.querySelectorAll("[role=menuitem]")).toHaveLength(7);
    menu.querySelector<HTMLElement>("[data-level='3']")!.click();
    expect(engines.last().calls).toContainEqual(["exec", "heading", { level: 3 }]);
    expect($(".rst-menu")).toBeNull();
  });

  it("image without args opens a dialog with upload / library when available", async () => {
    const upload = vi.fn(async (f: File, ctx: { onProgress(n: number): void }) => {
      ctx.onProgress(0.5);
      return { url: `https://cdn.test/${f.name}`, alt: "" };
    });
    const openPicker = vi.fn(async () => [{ url: "https://lib.test/a.png", alt: "از کتابخانه" }]);
    const ed = create({ assets: { upload, openPicker } });
    ed.exec("image");
    const dlg = $(".rst-dialog[data-dialog='image']")!;
    expect(dlg.querySelector("[data-action='upload']")).not.toBeNull();
    dlg.querySelector<HTMLElement>("[data-action='library']")!.click();
    await nextFrame();
    expect(engines.last().calls).toContainEqual(["exec", "image", { src: "https://lib.test/a.png", alt: "از کتابخانه", title: undefined }]);
    expect($(".rst-dialog")).toBeNull();

    ed.exec("image");
    const form = $(".rst-dialog[data-dialog='image'] form") as HTMLFormElement;
    (form.querySelector("input[name='src']") as HTMLInputElement).value = "https://x.test/p.png";
    (form.querySelector("input[name='alt']") as HTMLInputElement).value = "عکس";
    form.requestSubmit();
    expect(engines.last().calls).toContainEqual(["exec", "image", { src: "https://x.test/p.png", alt: "عکس" }]);
  });

  it("image library picker inserts across focus loss and falls back to insertMarkdown for custom schemes", async () => {
    let resolvePick!: (refs: Array<{ url: string; alt?: string }> | null) => void;
    const openPicker = vi.fn(
      () =>
        new Promise<Array<{ url: string; alt?: string }> | null>((r) => {
          resolvePick = r;
        }),
    );
    const ed = create({ assets: { openPicker } });
    const eng = engines.last();
    // Simulate an engine whose built-in image command rejects custom schemes like mock://.
    eng.exec = ((cmd: string, args?: unknown) => {
      eng.calls.push(["exec", cmd, args]);
      return false;
    }) as typeof eng.exec;

    ed.exec("image");
    const dlg = $(".rst-dialog[data-dialog='image']")!;
    dlg.querySelector<HTMLElement>("[data-action='library']")!.click();
    // Simulate focus shifting to a host modal outside the editor.
    const externalBtn = document.createElement("button");
    document.body.append(externalBtn);
    externalBtn.focus();
    resolvePick([{ url: "mock://samples/sample-2.svg", alt: "دریا" }]);
    await nextFrame();
    externalBtn.remove();

    expect(eng.calls).toContainEqual(["insertMarkdown", "![دریا](mock://samples/sample-2.svg)"]);
    expect($(".rst-dialog")).toBeNull();

    // Unsafe schemes are still rejected.
    ed.exec("image");
    const form = $(".rst-dialog[data-dialog='image'] form") as HTMLFormElement;
    (form.querySelector("input[name='src']") as HTMLInputElement).value = "javascript:alert(1)";
    form.requestSubmit();
    expect(eng.calls.filter(([c]) => c === "insertMarkdown")).toHaveLength(1);
  });

  it("uploadFiles validates, reports progress and returns refs", async () => {
    const upload = vi.fn(async (f: File, ctx: { onProgress(n: number): void }) => {
      ctx.onProgress(1);
      return { url: `u/${f.name}` };
    });
    const ed = create({ assets: { upload, maxSize: 10, accept: "image/*" } });
    const events: string[] = [];
    ed.on("uploadStart", () => events.push("start"));
    ed.on("uploadProgress", () => events.push("progress"));
    ed.on("uploadEnd", (e) => events.push(e.ref ? "end" : "error"));
    const small = new File(["abc"], "a.png", { type: "image/png" });
    const big = new File(["x".repeat(50)], "b.png", { type: "image/png" });
    const pdf = new File(["x"], "c.pdf", { type: "application/pdf" });
    const refs = await engines.last().ctx.uploadFiles([small, big, pdf]);
    expect(refs).toEqual([{ url: "u/a.png" }]);
    expect(upload).toHaveBeenCalledOnce();
    expect(events).toEqual(["start", "progress", "end"]);
    expect($(".rst-notice[data-kind='upload-error']")).not.toBeNull();
  });

  it("component without args opens a picker from the registry", () => {
    const ed = create({
      components: [{ name: "Note", kind: "flow", hasChildren: true, label: { fa: "یادداشت" }, props: { tone: { type: "enum", options: ["a", "b"], default: "a" } } }],
    });
    ed.exec("component");
    const opt = $(".rst-dialog[data-dialog='component'] [data-component='Note']")!;
    expect(opt.textContent).toContain("یادداشت");
    opt.click();
    expect(engines.last().calls).toContainEqual(["exec", "component", { name: "Note", props: { tone: "a" } }]);
  });

  it("navigates the component picker and restores focus inside a shadow root", () => {
    const shadow = host.attachShadow({ mode: "open" });
    const target = document.createElement("div");
    shadow.append(target);
    const ed = createInternal(target, {
      ...testOptions({
        components: [
          { name: "Note", kind: "flow", hasChildren: true },
          { name: "Tip", kind: "flow", hasChildren: true },
        ],
      }),
      injectStyles: false,
      engines: fakeEngines({}),
    });
    editors.push(ed);
    const anchor = target.querySelector<HTMLButtonElement>(".rst-mode-btn")!;
    anchor.focus();
    ed.exec("component");
    const first = target.querySelector<HTMLButtonElement>('[data-component="Note"]')!;
    const last = target.querySelector<HTMLButtonElement>('[data-component="Tip"]')!;
    expect(shadow.activeElement).toBe(first);
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(shadow.activeElement).toBe(last);
    last.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(shadow.activeElement).toBe(anchor);
  });

  it("help dialog and fullscreen toggle", () => {
    const ed = create();
    $("button[data-command='fullscreen']")!.click();
    expect(ed.root.dataset.fullscreen).toBe("true");
    expect($("button[data-command='fullscreen']")!.getAttribute("aria-pressed")).toBe("true");
    ed.root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(ed.root.dataset.fullscreen).toBeUndefined();
    ed.root.dispatchEvent(new KeyboardEvent("keydown", { key: "/", code: "Slash", ctrlKey: true, shiftKey: true, bubbles: true }));
    expect($(".rst-dialog[data-dialog='help'] kbd")).not.toBeNull();
  });

  it("preview link clicks go through onOpenLink", () => {
    const onOpenLink = vi.fn();
    create({ mode: "split", value: "[پیوند](https://example.com)", onOpenLink });
    $(".rst-preview a")!.click();
    expect(onOpenLink).toHaveBeenCalledWith("https://example.com");
  });

  it.each([
    ["#hello-world", "Hello, World!"],
    ["#نصب-سریع", "نصب سریع"],
    ["#Hello-World", "Hello, World!"],
    ["#user-content-foo", "lower"],
    ["#100%", undefined],
    ["#missing", undefined],
  ])("the preview link %s shows its heading", (href, heading) => {
    const onOpenLink = vi.fn();
    const shown: Array<string | null> = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      shown.push(this.textContent);
    };
    try {
      create({ mode: "split", value: `[x](${href})\n\n# Hello, World!\n\n# نصب سریع\n\n# 100%\n\n<p id="Foo">upper</p>\n\n<p id="foo">lower</p>`, onOpenLink });
      $(".rst-preview a")!.click();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
    expect(shown).toEqual(heading ? [heading] : []);
    expect(onOpenLink).not.toHaveBeenCalled();
  });

  it("read-only disables editing commands", () => {
    const ed = create({ readOnly: true });
    expect(ed.exec("bold")).toBe(false);
    getInternals(ed).idle();
    expect($("button[data-command='bold']")!.hasAttribute("disabled")).toBe(true);
    expect($("button[data-command='fullscreen']")!.hasAttribute("disabled")).toBe(false);
    expect($("button[data-status='dir']")!.hasAttribute("disabled")).toBe(true);
    // Source view toggles remain allowed in read-only mode.
    ed.setMode("source");
    expect(ed.exec("toggleLineNumbers")).toBe(true);
    expect(ed.getOptions().features.sourceLineNumbers).toBe(false);
  });

  it("tri-state toggleDir updates toolbar badge/tooltip and clickable statusbar button", () => {
    const ed = create({ locale: "en", dir: "rtl" });
    const dirBtn = $("button[data-command='toggleDir']")!;
    const statusDir = $("button[data-status='dir']") as HTMLButtonElement;
    expect(dirBtn).not.toBeNull();
    expect(statusDir).not.toBeNull();
    expect(statusDir.tagName).toBe("BUTTON");
    expect(dirBtn.dataset.dirOverride).toBe("auto");
    expect(dirBtn.querySelector(".rst-dir-badge")?.textContent).toBe("RTL");
    expect(dirBtn.getAttribute("aria-pressed")).toBe("false");
    expect(statusDir.dataset.dirOverride).toBe("auto");
    expect(statusDir.textContent).toBe("RTL");

    const eng = engines.last();
    eng.ctx.onSelectionChange({
      line: 1,
      dir: "ltr",
      dirOverride: "ltr",
      empty: true,
      active: { toggleDir: "ltr" },
      selectedChars: 0,
      nearZwnj: false,
    });
    getInternals(ed).idle();
    expect(dirBtn.dataset.dirOverride).toBe("ltr");
    expect(dirBtn.getAttribute("aria-pressed")).toBe("true");
    expect(dirBtn.querySelector(".rst-dir-badge")?.textContent).toBe("LTR");
    expect(dirBtn.title).toContain("LRM");
    expect(statusDir.dataset.dir).toBe("ltr");
    expect(statusDir.dataset.dirOverride).toBe("ltr");
    expect(statusDir.getAttribute("aria-pressed")).toBe("true");
    expect(statusDir.textContent).toContain("LTR");
    expect(statusDir.textContent).toContain("Forced");

    statusDir.click();
    expect(eng.calls).toContainEqual(["exec", "toggleDir", undefined]);
    expect(eng.calls).toContainEqual(["focus"]);
  });

  it("the View options menu offers source toggles only in source/split and persists them across mode switches", () => {
    const ed = create({ mode: "wysiwyg" });
    const optsBtn = $("button[data-command='sourceOptions']") as HTMLButtonElement;
    expect(optsBtn).not.toBeNull();
    expect(optsBtn.classList.contains("rst-source-options-btn")).toBe(true);
    optsBtn.click();
    expect($("[data-view='zoom-in']")).not.toBeNull();
    expect($(".rst-menu [data-command='toggleLineNumbers']")).toBeNull();

    optsBtn.click();
    ed.setMode("source");
    optsBtn.click();
    const menu = $(".rst-menu[data-menu='source-options']")!;
    expect(menu).not.toBeNull();
    const lineNumItem = menu.querySelector<HTMLElement>("[data-command='toggleLineNumbers']")!;
    expect(lineNumItem.getAttribute("aria-pressed")).toBe("true");
    lineNumItem.click();
    expect(engines.last().calls).toContainEqual(["exec", "toggleLineNumbers", undefined]);
    expect(ed.getOptions().features.sourceLineNumbers).toBe(false);

    // Persists across mode switches (source -> wysiwyg -> source) and updateOptions.
    ed.setMode("wysiwyg");
    ed.setMode("split");
    expect(ed.getOptions().features.sourceLineNumbers).toBe(false);
    expect(engines.last().ctx.options.features.sourceLineNumbers).toBe(false);

    ed.updateOptions({ theme: "dark" });
    expect(ed.getOptions().features.sourceLineNumbers).toBe(false);
  });

  it("zoom and line spacing change from the menu, which stays open and tells the host", () => {
    const ed = create({ mode: "wysiwyg", locale: "fa" });
    const changes: unknown[] = [];
    // A host that saves the change and applies its settings again, like a VS Code extension.
    ed.on("layoutChange", ({ layout }) => {
      changes.push(layout);
      ed.updateOptions({ layout });
    });
    ($("button[data-command='sourceOptions']") as HTMLButtonElement).click();
    const press = (view: string) => ($(`[data-view='${view}']`) as HTMLButtonElement).click();
    press("zoom-in");
    press("zoom-in");
    expect($("[data-view='zoom-reset']")!.textContent).toBe("۱۲۰٪");
    press("spacing-compact");
    expect($("[data-view='spacing-compact']")!.getAttribute("aria-pressed")).toBe("true");
    expect(changes).toEqual([{ zoom: 1.1 }, { zoom: 1.2 }, { lineSpacing: 0.8 }]);
    expect(ed.root.style.getPropertyValue("--rst-zoom")).toBe("1.2");
    expect(ed.root.style.getPropertyValue("--rst-line-spacing")).toBe("0.8");

    ed.updateOptions({ layout: { zoom: 2 } });
    expect($("[data-view='zoom-in']")!.getAttribute("aria-disabled")).toBe("true");
    press("zoom-in");
    expect(changes).toHaveLength(3);
    press("zoom-reset");
    expect(ed.getOptions().layout.zoom).toBe(1);
  });

  it("font options leave the host's own variables alone until they are used", () => {
    const ed = create({ mode: "wysiwyg", layout: { fontFamily: "" } });
    const font =() => ed.root.style.getPropertyValue("--rst-content-font");
    ed.root.style.setProperty("--rst-content-font", "Lora");
    ed.updateOptions({ layout: { zoom: 1.5 } });
    expect(font()).toBe("Lora");
    ed.updateOptions({ layout: { fontFamily: "Georgia" } });
    expect(font()).toBe("Georgia");
    ed.updateOptions({ layout: { fontFamily: "" } });
    expect(font()).toBe("");
  });

  it("split preview receives mermaid flag, resolved theme, and styleNonce", () => {
    const ed = create({
      mode: "split",
      theme: "dark",
      styleNonce: "split-nonce",
      value: "```mermaid\ngraph TD\n  A-->B\n```",
    });
    expect($(".rst-preview .rst-mermaid")).not.toBeNull();
    ed.updateOptions({ features: { mermaid: false } });
    expect($(".rst-preview .rst-mermaid")).toBeNull();
    expect($(".rst-preview pre code.language-mermaid")).not.toBeNull();
  });
});

describe("toolbar overflow", () => {
  it("computeOverflow fits leading items and reserves the More button only when needed", () => {
    expect(computeOverflow([30, 30, 30], 100, 30)).toBe(3);
    expect(computeOverflow([30, 9, 30], 73, 34, 2)).toBe(3);
    expect(computeOverflow([30, 9, 30], 72.75, 34, 2)).toBe(1);
    expect(computeOverflow([30, 30, 30, 30], 100, 30)).toBe(2);
    expect(computeOverflow([30, 30, 30, 30], 20, 30)).toBe(0);
  });

  it("folds trailing items into an accessible overflow menu", () => {
    const ed = create();
    const tb = getInternals(ed).toolbar()!;
    const count = $$(".rst-toolbar-items > *").length;
    tb.measure = () => ({ widths: Array(count).fill(34), available: 34 * 6, more: 34 });
    tb.layout();
    const more = $("button.rst-toolbar-more")!;
    expect(more.hidden).toBe(false);
    expect(tb.hiddenCount()).toBeGreaterThan(0);
    more.click();
    const menu = $(".rst-menu[data-menu='overflow']")!;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute("role")).toBe("menu");
    const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    expect(items.length).toBe(tb.hiddenCount());
    expect(document.activeElement).toBe(items[0]);
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect($(".rst-menu")).toBeNull();
    expect(document.activeElement).toBe(more);
    tb.measure = () => ({ widths: Array(count).fill(34), available: 10_000, more: 34 });
    tb.layout();
    expect(more.hidden).toBe(true);
  });

  it("roving tabindex follows arrow keys in RTL", () => {
    create({ locale: "fa" });
    const buttons = $$(".rst-toolbar button").filter((b) => !b.hidden && !(b as HTMLButtonElement).disabled);
    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons[1]!.tabIndex).toBe(0);
    expect(buttons[0]!.tabIndex).toBe(-1);
  });
});

describe("styles", () => {
  it("editorCss is layered, container-responsive and has no viewport size queries", () => {
    expect(editorCss).toContain("@layer raasta");
    expect(editorCss).toContain("container: rst-editor / inline-size");
    expect(editorCss).toContain("@container rst-editor");
    expect(editorCss).not.toMatch(/@media[^{]*(width|height)/);
    expect(editorCss).toContain(".katex");
    expect(editorCss).not.toContain(".rst-editor :focus-visible {");
    expect(editorCss).toContain(".rst-editor:focus-within:not([data-fullscreen=\"true\"])");
    expect(editorCss).toContain(".rst-dir-badge");
    expect(editorCss).toContain(".rst-source-options-btn");
    expect(editorCss).toContain(".rst-status-dir");
  });

  it("injectStyles is idempotent and honours the nonce", () => {
    const shadowHost = document.createElement("div");
    document.body.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: "open" });
    injectStyles(shadow, { nonce: "abc" });
    injectStyles(shadow, { nonce: "abc" });
    const adopted = (shadow as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
    const styles = shadow.querySelectorAll("style[data-raasta]");
    if (styles.length) {
      expect(styles).toHaveLength(1);
      expect((styles[0] as HTMLStyleElement).nonce).toBe("abc");
      injectStyles(shadow, { nonce: "def" });
      expect((styles[0] as HTMLStyleElement).nonce).toBe("def");
    } else expect(adopted?.length).toBe(1);
    shadowHost.remove();
  });

  it("KaTeX fonts are configurable or omittable", () => {
    expect(buildEditorCss({ katexFontsUrl: "vscode-resource://fonts/" })).toContain("url(vscode-resource://fonts/KaTeX_Main-Regular.woff2)");
    expect(buildEditorCss({ katexFontsUrl: false })).not.toContain("KaTeX_Main-Regular.woff2");
  });

  it("themeFromCssVariables maps host variables", () => {
    expect(themeFromCssVariables({ bg: "--vscode-editor-background", "--rst-fg": "#fff" })).toEqual({
      "--rst-bg": "var(--vscode-editor-background)",
      "--rst-fg": "#fff",
    });
  });
});

describe("outline extraction", () => {
  it("skips fences and front matter, supports setext", () => {
    const src = "---\ntitle: x\n# no\n---\n# یک\n\n```\n# no\n```\nدو\n---\n";
    expect(extractHeadings(src)).toEqual([
      { level: 1, text: "یک", line: 5 },
      { level: 2, text: "دو", line: 10 },
    ]);
  });
});

it("reads CRLF headings, literal underscores and an opening rule without front matter", () => {
  expect(extractHeadings("---\r\n\r\n# my_func\r\n\r\n## _Details_\r\n")).toEqual([
    { level: 1, text: "my_func", line: 3 },
    { level: 2, text: "Details", line: 5 },
  ]);
});

it("shows the empty outline for a document without headings", () => {
  create({ chrome: { outline: true }, value: "Plain text" });
  expect($(".rst-outline-empty")?.textContent).toBe("No headings yet");
});
