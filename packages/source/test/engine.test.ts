import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import {
  createComponentRegistry,
  createPipeline,
  createTranslator,
  getMessages,
  pipelineOptionsFrom,
  resolveOptions,
  type EditorEngine,
  type EditorOptions,
  type EngineContext,
} from "@raasta/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSourceEngine, sourceCss } from "../src/index.js";
import { minimalChange } from "../src/engine.js";
import { uploadAt } from "../src/paste.js";
import { testOptions } from "../../core/test/options.js";
import { components } from "./helpers.js";

beforeAll(() => {
  // jsdom lacks layout APIs CodeMirror measures with.
  const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} }) as DOMRect;
  const list = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= rect;
  Range.prototype.getClientRects ??= list;
});

let engines: EditorEngine[] = [];
afterEach(() => {
  engines.forEach((e) => e.destroy());
  engines = [];
  document.body.innerHTML = "";
});

function mount(value: string, opts: EditorOptions = {}) {
  const options = resolveOptions(testOptions({ locale: "fa", ...opts, components }));
  const calls = { change: 0, selection: 0, modes: [] as string[] };
  const ctx: EngineContext = {
    options,
    pipeline: createPipeline({ ...pipelineOptionsFrom(options), registry: createComponentRegistry(components) }),
    registry: createComponentRegistry(components),
    t: createTranslator(getMessages(options.locale)),
    onChange: () => void calls.change++,
    onSelectionChange: () => void calls.selection++,
    onFocus: () => {},
    onBlur: () => {},
    requestMode: (m) => void calls.modes.push(m),
    uploadFiles: vi.fn(async (files: File[]) => files.map((f) => ({ url: `https://cdn/${f.name}`, mime: f.type }))),
    pickAssets: async () => null,
    editor: {} as EngineContext["editor"],
  };
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const engine = createSourceEngine(parent, value, ctx);
  engines.push(engine);
  const view = (engine as unknown as { editorView: EditorView }).editorView;
  return { engine, view, ctx, calls, parent };
}

describe("source engine", () => {
  it("mounts inside .rst-source and returns the input byte-identically", () => {
    const value = "# سلام\r\n\r\nline\nmixed\r\n";
    const { engine, parent } = mount(value);
    expect(parent.querySelector(".rst-source .cm-editor .cm-content")).not.toBeNull();
    expect(engine.getValue()).toBe(value);
    const crlf = "a\r\nb\r\n";
    const m = mount(crlf);
    m.engine.insertText("x");
    expect(m.engine.getValue()).toBe("xa\r\nb\r\n");
  });

  it("sets per-line direction attributes", () => {
    const { parent } = mount("# سلام\n\n```js\nconst a = 1;\n```\n\nEnglish");
    const lines = [...parent.querySelectorAll(".cm-line")];
    expect(lines.map((l) => l.getAttribute("dir"))).toEqual(["rtl", "rtl", "ltr", "ltr", "ltr", "rtl", "ltr"]);
    expect(lines[2]!.classList.contains("rst-line-code")).toBe(true);
    expect(lines[0]!.classList.contains("rst-line-h1")).toBe(true);
  });

  it("isolates inline LTR runs in RTL lines", () => {
    const { parent } = mount("متن `code` و https://x.com پایان");
    const iso = [...parent.querySelectorAll(".rst-isolate")].map((e) => e.textContent);
    expect(iso).toEqual(["`code`", "https://x.com"]);
  });

  it("executes commands and reports changes", () => {
    const { engine, view, calls } = mount("سلام دنیا");
    view.dispatch({ selection: { anchor: 0, head: 4 } });
    expect(engine.can("bold")).toBe(true);
    expect(engine.exec("bold")).toBe(true);
    expect(engine.getValue()).toBe("**سلام** دنیا");
    expect(calls.change).toBe(1);
    expect(engine.getSelectionInfo()).toMatchObject({ line: 1, dir: "rtl", active: { bold: true } });
    expect(engine.exec("undo")).toBe(true);
    expect(engine.getValue()).toBe("سلام دنیا");
    expect(engine.can("toggleDir")).toBe(true);
    expect(engine.can("addRowAfter")).toBe(false);
  });

  it("resets history on setValue(addToHistory: false) without emitting change", () => {
    const { engine, calls } = mount("a");
    engine.insertText("b");
    engine.setValue("new", { addToHistory: false });
    expect(engine.getValue()).toBe("new");
    expect(engine.can("undo")).toBe(false);
    expect(calls.change).toBe(1);
  });

  it("applies external setValue as a minimal diff that keeps the selection", () => {
    const { engine, view } = mount("first line\nsecond مورد\nthird");
    const pos = view.state.doc.line(3).from + 2;
    view.dispatch({ selection: { anchor: pos } });
    engine.setValue("first line edited\nsecond مورد\nthird");
    expect(engine.getValue()).toBe("first line edited\nsecond مورد\nthird");
    expect(view.state.selection.main.head).toBe(pos + " edited".length);
    expect(engine.can("undo")).toBe(true);
  });

  it("moves the caret to the change on request", () => {
    const { engine, view } = mount("first line\nsecond\n");
    view.dispatch({ selection: { anchor: 15 } });
    engine.setValue("first NEW line\nsecond\n", { revealChange: true });
    expect(view.state.selection.main.head).toBe("first NEW ".length);
  });
  it("routes undo and redo to the host history and keeps none itself", () => {
    const history = { undo: vi.fn(), redo: vi.fn(), canRedo: () => false };
    const { engine, view } = mount("a", { history });
    engine.insertText("b");
    expect(engine.can("undo")).toBe(true);
    expect(engine.can("redo")).toBe(false);
    expect(engine.exec("undo")).toBe(true);
    runScopeHandlers(view, new KeyboardEvent("keydown", { key: "z", ctrlKey: true }), "editor");
    expect(history.undo).toHaveBeenCalledTimes(2);
    expect(engine.getValue()).toBe("ba");
  });

  it("inserts ZWNJ through the shortcut handler and shows invisibles", () => {
    const { engine, parent } = mount("می");
    expect(engine.exec("insertZwnj")).toBe(true);
    expect(engine.getValue()).toBe("‌می");
    expect(engine.getSelectionInfo().nearZwnj).toBe(true);
    expect(parent.querySelector(".rst-invisible")).toBeNull();
    engine.exec("toggleInvisibles");
    expect(parent.querySelector('.rst-invisible[data-char="zwnj"]')).not.toBeNull();
    expect(engine.getSelectionInfo().active.toggleInvisibles).toBe(true);
  });

  it("honours readOnly live through updateOptions", () => {
    const { engine, ctx } = mount("text");
    engine.updateOptions(resolveOptions({ ...ctx.options, readOnly: true, components }));
    expect(engine.exec("bold")).toBe(false);
    engine.insertText("x");
    expect(engine.getValue()).toBe("text");
    expect(engine.can("bold")).toBe(false);
  });

  it.each([
    ["toggleLineNumbers", ".cm-lineNumbers", true],
    ["toggleActiveLine", ".cm-activeLine", true],
    ["toggleWordWrap", ".cm-lineWrapping", true],
    ["toggleMonospace", ".cm-editor.rst-source-mono", true],
  ] as const)("runs %s in read-only mode and reports the live display state", (command, selector, initial) => {
    const { engine, parent, calls } = mount("hello", { readOnly: true });
    expect(engine.can(command)).toBe(true);
    expect(engine.getSelectionInfo().active[command]).toBe(initial);
    expect(!!parent.querySelector(selector)).toBe(initial);
    const count = calls.selection;
    for (const enabled of [!initial, initial]) {
      expect(engine.exec(command)).toBe(true);
      expect(engine.getSelectionInfo().active[command]).toBe(enabled);
      expect(!!parent.querySelector(selector)).toBe(enabled);
      if (command === "toggleActiveLine") expect(!!parent.querySelector(".cm-activeLineGutter")).toBe(enabled);
    }
    expect(calls.selection).toBe(count + 2);
    expect(calls.change).toBe(0);
    expect(engine.getValue()).toBe("hello");
  });

  it("applies display options at mount and updates the same view in place", () => {
    const features = { sourceLineNumbers: false, sourceActiveLine: false, sourceWordWrap: false, sourceMonospace: true };
    const { engine, parent, view, ctx } = mount("first\nsecond", { features });
    const { dom } = view;
    const active = { toggleLineNumbers: false, toggleActiveLine: false, toggleWordWrap: false, toggleMonospace: true };
    expect(engine.getSelectionInfo().active).toMatchObject(active);
    expect(dom.classList.contains("rst-source-mono")).toBe(true);
    expect(dom.querySelector(".cm-lineNumbers, .cm-activeLine, .cm-lineWrapping")).toBeNull();
    engine.setCursorLine(2);
    engine.updateOptions(resolveOptions({
      ...ctx.options,
      components,
      features: { sourceLineNumbers: true, sourceActiveLine: true, sourceWordWrap: true, sourceMonospace: false },
    }));
    expect(parent.querySelector(".cm-editor")).toBe(dom);
    expect(engine.getSelectionInfo()).toMatchObject({
      line: 2, active: { toggleLineNumbers: true, toggleActiveLine: true, toggleWordWrap: true, toggleMonospace: false },
    });
    expect(dom.querySelector(".cm-lineNumbers .cm-activeLineGutter")).not.toBeNull();
    expect(dom.querySelector(".cm-activeLine")?.textContent).toBe("second");
    expect(dom.querySelector(".cm-lineWrapping")).not.toBeNull();
    expect(dom.classList.contains("rst-source-mono")).toBe(false);
    engine.exec("toggleMonospace");
    engine.setValue("new", { addToHistory: false });
    expect(engine.getSelectionInfo().active.toggleMonospace).toBe(true);
    expect(view.dom.classList.contains("rst-source-mono")).toBe(true);
  });

  it.each([
    ["# سلام", "rtl", "ltr", 2],
    ["> - [ ] English", "ltr", "rtl", 8],
    ["123", "rtl", "ltr", 0],
  ] as const)("cycles the direction shortcut on %s and keeps the cursor past its mark", (value, natural, opposite, prefix) => {
    const { engine, view } = mount(value, { dir: "rtl" });
    view.dispatch({ selection: { anchor: prefix } });
    for (const dir of [opposite, natural, "auto"] as const) {
      const key = new KeyboardEvent("keydown", { key: "D", code: "KeyD", keyCode: 68, ctrlKey: true, shiftKey: true });
      expect(runScopeHandlers(view, key, "editor")).toBe(true);
      const mark = dir === "rtl" ? "\u200f" : dir === "ltr" ? "\u200e" : "";
      expect(engine.getValue()).toBe(value.slice(0, prefix) + mark + value.slice(prefix));
      expect(view.state.selection.main.head).toBe(prefix + mark.length);
      expect(engine.getSelectionInfo()).toMatchObject({
        dir: dir === "auto" ? natural : dir, dirOverride: dir, active: { toggleDir: dir === "auto" ? false : dir },
      });
    }
  });

  it("uses the primary head's direction once per selected line and preserves blank separators", () => {
    const value = "# title\n> \u200f\u200e\u061cپایان\n\n- [ ] مورد\nlast";
    const { engine, view, calls } = mount(value, { extensions: { source: [EditorState.allowMultipleSelections.of(true)] } });
    const doc = view.state.doc;
    const heading = doc.line(1);
    const quote = doc.line(2);
    const task = doc.line(4);
    // Two cursors on the heading. The primary range runs backwards to the marked quote.
    view.dispatch({ selection: EditorSelection.create([
      EditorSelection.cursor(2), EditorSelection.cursor(heading.to),
      EditorSelection.range(doc.line(5).from, quote.from + 2),
    ], 2) });
    const selectedText = view.state.sliceDoc(task.from, task.to);
    expect(engine.getSelectionInfo().dirOverride).toBe("rtl");
    // The quote already explicitly matches its natural RTL direction, so the next state is auto.
    expect(engine.exec("toggleDir")).toBe(true);
    expect(engine.getValue()).toBe(value.replace("\u200f\u200e\u061c", ""));
    expect(engine.exec("toggleDir")).toBe(true);
    expect(engine.getValue()).toBe("# \u200etitle\n> \u200eپایان\n\n- [ ] \u200eمورد\nlast");
    expect(view.state.selection.ranges.map((r) => r.head)).toEqual([3, heading.to + 1, quote.from + 4]);
    expect(view.state.selection.main.anchor).toBe(view.state.doc.line(5).from);
    expect(view.state.selection.mainIndex).toBe(2);
    expect(calls.change).toBe(2);
    expect(engine.exec("undo")).toBe(true);
    expect(view.state.doc.line(4).text).toBe(selectedText);
    expect(engine.getValue()).toBe(value.replace("\u200f\u200e\u061c", ""));
  });

  it("leaves structural and verbatim lines intact when applying a direction to a selection", () => {
    const protectedBlocks = [
      "---\ntitle: Example\n---",
      "```mermaid\ngraph LR\nA-->B\n```",
      "$$\nx = 1\n$$",
      "| a | b |\n|---|---|\n| 1 | 2 |",
      "<Note />",
    ];
    for (const block of protectedBlocks) {
      const { engine, view } = mount(block + "\n\nProse");
      expect(engine.can("toggleDir"), block).toBe(false);
      expect(engine.exec("toggleDir"), block).toBe(false);
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      expect(engine.exec("toggleDir", { dir: "rtl" })).toBe(true);
      expect(engine.getValue()).toBe(block + "\n\n\u200fProse");
    }
  });

  it("sets explicit overrides idempotently, removes only leading marks, and respects read-only", () => {
    const { engine, view, ctx, calls } = mount("1. \u200e\u200f\u061cA\u200eB");
    view.dispatch({ selection: { anchor: 3 } });
    expect(engine.exec("toggleDir", { dir: "rtl" })).toBe(true);
    expect(view.state.selection.main.head).toBe(4);
    expect(engine.getValue()).toBe("1. \u200fA\u200eB");
    expect(engine.exec("toggleDir", { dir: "rtl" })).toBe(true);
    expect(calls.change).toBe(1);
    expect(engine.exec("toggleDir", { dir: "auto" })).toBe(true);
    expect(engine.getValue()).toBe("1. A\u200eB");
    expect(view.state.selection.main.head).toBe(3);
    engine.updateOptions({ ...ctx.options, readOnly: true });
    expect(engine.can("toggleDir")).toBe(false);
    expect(engine.exec("toggleDir")).toBe(false);
    expect(engine.getValue()).toBe("1. A\u200eB");
  });

  it("inserts a Mermaid starter as a standalone fenced block and preserves CRLF", () => {
    const { engine, view } = mount("before\r\nafter");
    view.dispatch({ selection: { anchor: 6 } });
    expect(engine.can("mermaid")).toBe(true);
    expect(engine.exec("mermaid")).toBe(true);
    expect(engine.getValue()).toBe("before\r\n\r\n```mermaid\r\ngraph TD\r\n  A[Start] --> B[End]\r\n```\r\n\r\nafter");
    expect(view.state.doc.lines).toBe(8);
    expect(engine.exec("undo")).toBe(true);
    expect(engine.getValue()).toBe("before\r\nafter");
  });

  it.each<EditorOptions>([
    { features: { mermaid: false } }, { features: { codeBlocks: false } }, { readOnly: true },
  ])("disables Mermaid insertion with %j", (options) => {
    const { engine } = mount("text", options);
    expect(engine.can("mermaid")).toBe(false);
    expect(engine.exec("mermaid")).toBe(false);
    expect(engine.getValue()).toBe("text");
  });

  it("returns diagnostics for broken MDX", () => {
    const { engine } = mount("<Callout>\n\nunclosed");
    const diags = engine.getDiagnostics!();
    expect(diags.some((d) => d.severity === "error")).toBe(true);
    engine.setValue("ok", { addToHistory: false });
    expect(engine.getDiagnostics!().filter((d) => d.severity === "error")).toEqual([]);
  });

  it("supports line navigation hooks", () => {
    const { engine, view } = mount("a\nb\nc");
    engine.setCursorLine(3);
    expect(view.state.selection.main.head).toBe(4);
    expect(engine.getTopLine()).toBe(1);
    const off = engine.onScroll!(() => {});
    off();
  });

  it("inserts markdown blocks on their own lines", () => {
    const { engine } = mount("para");
    engine.insertMarkdown("| a |\n| - |");
    expect(engine.getValue()).toBe("para\n\n| a |\n| - |\n");
  });

  it("disables JSX syntax for plain .md documents", () => {
    const nodeNames = (view: EditorView) => {
      const out = new Set<string>();
      ensureSyntaxTree(view.state, view.state.doc.length, 5000)!.iterate({ enter: (n) => void out.add(n.name) });
      return out;
    };
    const md = mount("text <b>x</b> <Callout />", { format: "md" } as EditorOptions);
    expect(nodeNames(md.view).has("HTMLTag")).toBe(true);
    expect(nodeNames(md.view).has("JsxTag")).toBe(false);
    expect(md.engine.can("component")).toBe(false);
    const mdx = mount("text <b>x</b>");
    expect(nodeNames(mdx.view).has("JsxTag")).toBe(true);
  });

  it("binds the shared keymap", () => {
    const { engine, view, calls } = mount("می");
    view.dispatch({ selection: { anchor: 2 } });
    const key = (init: KeyboardEventInit) => runScopeHandlers(view, new KeyboardEvent("keydown", init), "editor");
    expect(key({ key: " ", shiftKey: true })).toBe(true);
    expect(engine.getValue()).toBe("می\u200c");
    expect(key({ key: "/", ctrlKey: true })).toBe(true);
    expect(calls.modes).toEqual(["wysiwyg"]);
    expect(key({ key: "b", ctrlKey: true })).toBe(true);
    expect(engine.getValue()).toBe("می\u200c****");
  });

  it("replaces upload placeholders with the uploaded asset", async () => {
    const { engine, view, ctx } = mount("متن ");
    const file = new File(["x"], "photo.png", { type: "image/png" });
    uploadAt(view, 4, [file], {
      features: ctx.options.features,
      pipeline: ctx.pipeline,
      canUpload: true,
      uploadFiles: ctx.uploadFiles,
      t: ctx.t,
      alive: () => true,
    });
    expect(engine.getValue()).toMatch(/^متن !\[.*photo\.png.*\]\(\)$/);
    view.dispatch({ changes: { from: 0, insert: "پیش " } });
    await Promise.resolve();
    await Promise.resolve();
    expect(engine.getValue()).toBe("پیش متن ![photo](https://cdn/photo.png)");
  });

  it("renders lint markers immediately on mount and setValue, including newline-end diagnostics", () => {
    const { engine, parent } = mount("<Callout>\n\nunclosed");
    expect(parent.querySelector(".cm-lintRange-error")).not.toBeNull();
    engine.setValue("ok", { addToHistory: false });
    expect(parent.querySelector(".cm-lintRange-error")).toBeNull();
    // An unclosed `{` reports its diagnostic at the trailing newline; it must still produce a range mark.
    engine.setValue("این جمله یک آکولاد { سرگردان دارد.\n\nپاراگراف بعد.\n");
    expect(parent.querySelector(".cm-lintRange-error")).not.toBeNull();
    (engine as unknown as { forceLinting(): void }).forceLinting();
    expect(parent.querySelector(".cm-lintRange-error")).not.toBeNull();
  });

  it("refreshes lint diagnostics on modeBlocked and unsubscribes on destroy", () => {
    const listeners = new Set<(p: { requested: string; diagnostics: ReturnType<NonNullable<EditorEngine["getDiagnostics"]>> }) => void>();
    const options = resolveOptions(testOptions({ locale: "fa", components }));
    const ctx: EngineContext = {
      options,
      pipeline: createPipeline({ ...pipelineOptionsFrom(options), registry: createComponentRegistry(components) }),
      registry: createComponentRegistry(components),
      t: createTranslator(getMessages(options.locale)),
      onChange: () => {},
      onSelectionChange: () => {},
      onFocus: () => {},
      onBlur: () => {},
      requestMode: () => {},
      uploadFiles: async () => [],
      pickAssets: async () => null,
      editor: {
        on: (_e: string, fn: (p: never) => void) => {
          listeners.add(fn as never);
          return () => listeners.delete(fn as never);
        },
      } as unknown as EngineContext["editor"],
    };
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const engine = createSourceEngine(parent, "<Callout>\n\nunclosed", ctx);
    expect(listeners.size).toBe(1);
    const diags = engine.getDiagnostics!();
    for (const fn of listeners) fn({ requested: "wysiwyg", diagnostics: diags });
    expect(parent.querySelector(".cm-lintRange-error")).not.toBeNull();
    engine.destroy();
    expect(listeners.size).toBe(0);
  });

  it("visits every logical offset across LTR islands in both arrow directions", () => {
    const mixed = "آغاز متن `const x` و واژه React با عدد ۱۴۰۳ و 2024 (پرانتز) پایان";
    const { view } = mount(`${mixed}\n`);
    const press = (key: "ArrowLeft" | "ArrowRight") => runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor");
    view.dispatch({ selection: { anchor: 0 } });
    const left: number[] = [];
    for (let i = 0; i < mixed.length + 8; i++) {
      press("ArrowLeft");
      const pos = view.state.selection.main.head;
      left.push(pos);
      if (pos === mixed.length) break;
    }
    expect(left.at(-1)).toBe(mixed.length);
    const seenLeft = new Set([0, ...left]);
    for (let i = 0; i <= mixed.length; i++) expect(seenLeft.has(i), `left missed ${i}`).toBe(true);

    const right: number[] = [];
    for (let i = 0; i < mixed.length + 8; i++) {
      press("ArrowRight");
      const pos = view.state.selection.main.head;
      right.push(pos);
      if (pos === 0) break;
    }
    expect(right.at(-1)).toBe(0);
    const seenRight = new Set([mixed.length, ...right]);
    for (let i = 0; i <= mixed.length; i++) expect(seenRight.has(i), `right missed ${i}`).toBe(true);
    // No dead keypresses in either direction.
    for (const seq of [
      [0, ...left],
      [mixed.length, ...right],
    ]) {
      expect(seq.every((o, i) => i === 0 || o !== seq[i - 1])).toBe(true);
    }
  });

  it("applies options.styleNonce to CodeMirror's cspNonce facet and updates it live", () => {
    // Remove any previously mounted style-mod tags so we inspect the one created with the nonce.
    for (const s of [...document.head.querySelectorAll("style")]) s.remove();
    const { engine, view, ctx } = mount("سلام", { styleNonce: "raasta-wb" });
    expect(view.state.facet(EditorView.cspNonce)).toBe("raasta-wb");
    expect([...document.head.querySelectorAll("style")].some((s) => s.getAttribute("nonce") === "raasta-wb")).toBe(true);
    engine.updateOptions(resolveOptions({ ...ctx.options, styleNonce: "next-nonce", components }));
    expect(view.state.facet(EditorView.cspNonce)).toBe("next-nonce");
    engine.updateOptions(resolveOptions({ ...ctx.options, styleNonce: undefined, components }));
    expect(view.state.facet(EditorView.cspNonce)).toBe("");
  });

  it("removes the placeholder and restores exact text when an upload fails or is rejected", async () => {
    const mkEnv = (ctx: EngineContext, uploadFiles: EngineContext["uploadFiles"]) => ({
      features: ctx.options.features,
      pipeline: ctx.pipeline,
      canUpload: true,
      uploadFiles,
      t: ctx.t,
      alive: () => true,
    });
    const file = () => new File(["x"], "f.png", { type: "image/png" });

    // End of line: no stray space left behind.
    const a = mount("a");
    uploadAt(a.view, 1, [file()], mkEnv(a.ctx, () => Promise.reject(new Error("nope"))));
    await new Promise((r) => setTimeout(r, 0));
    expect(a.engine.getValue()).toBe("a");

    // Before an existing newline: neither leaves a stray space nor deletes the newline.
    const b = mount("متن پیش از تصویر\n");
    uploadAt(b.view, 16, [file()], mkEnv(b.ctx, async () => []));
    await new Promise((r) => setTimeout(r, 0));
    expect(b.engine.getValue()).toBe("متن پیش از تصویر\n");

    // Replacing a selection: restores original selected text on failure.
    const c = mount("xSELy");
    uploadAt(c.view, 1, [file()], mkEnv(c.ctx, async () => []), 4);
    await new Promise((r) => setTimeout(r, 0));
    expect(c.engine.getValue()).toBe("xSELy");

    // Multi-file partial failure: keeps succeeded image without trailing separator newline.
    const d = mount("a\n");
    uploadAt(
      d.view,
      1,
      [file(), file(), file()],
      mkEnv(d.ctx, async () => [{ url: "https://cdn/ok.png", mime: "image/png" }]),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(d.engine.getValue()).toBe("a ![f](https://cdn/ok.png)\n");
  });

  it("exports scoped CSS in the raasta layer", () => {
    expect(sourceCss).toContain("@layer raasta");
    expect(sourceCss).toContain(".rst-source");
  });
});

describe("minimalChange", () => {
  it("finds the differing span", () => {
    expect(minimalChange("abc", "abc")).toBeNull();
    expect(minimalChange("hello world", "hello brave world")).toEqual({ from: 6, to: 6, insert: "brave " });
    expect(minimalChange("aXc", "aYc")).toEqual({ from: 1, to: 2, insert: "Y" });
  });
  it("never splits surrogate pairs", () => {
    const r = minimalChange("a\u{1F600}b", "a\u{1F601}b")!;
    expect(r).toEqual({ from: 1, to: 3, insert: "\u{1F601}" });
  });
});

describe("Tab and Shift-Tab", () => {
  // `|` marks the caret, or both ends of a selection.
  function press(text: string, shiftKey = false, features: EditorOptions["features"] = {}) {
    const [a, b, c] = text.split("|") as [string, string, string?];
    const { engine, view } = mount(a + b + (c ?? ""), { features });
    view.dispatch({ selection: { anchor: a.length, head: c === undefined ? a.length : a.length + b.length } });
    ensureSyntaxTree(view.state, view.state.doc.length, 5000);
    const handled = runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Tab", shiftKey }), "editor");
    return handled ? engine.getValue() : null;
  }
  const on = { tabIndents: true };

  it("indents and unindents code", () => {
    expect(press("```\none|\n```")).toBe("```\n  one\n```");
    expect(press("```\n  one|\n```", true)).toBe("```\none\n```");
    expect(press("```\n  - a|\n```", true)).toBe("```\n- a\n```");
    expect(press("> ```\n> one|\n> ```")).toBe("> ```\n>   one\n> ```");
    expect(press("> ```\n>   one|\n> ```", true)).toBe("> ```\n> one\n> ```");
  });

  it("changes the level of a list item inside a quote", () => {
    expect(press("> - one\n> - two|")).toBe("> - one\n>   - two");
    expect(press("> - one\n>   - two|", true)).toBe("> - one\n> - two");
    expect(press("> 1. one\n> 2. two|")).toBe("> 1. one\n>    2. two");
    expect(press(">- one\n>- two|")).toBe(">- one\n>   - two");
    expect(press("> - |one\n>\n> - two|")).toBe(">   - one\n>\n>   - two");
  });

  it("finds the parent past a quote inside the list", () => {
    expect(press("1. one\n   > note\n   - two|", true)).toBe("1. one\n   > note\n- two");
  });

  it("leaves plain text alone by default", () => {
    expect(press("one|")).toBeNull();
    expect(press("  one|", true)).toBeNull();
  });

  it("indents plain text with tabIndents", () => {
    expect(press("one| two", false, on)).toBe("one   two");
    expect(press("|one\ntwo|", false, on)).toBe("  one\n  two");
    expect(press("  one|", true, on)).toBe("one");
    expect(press("one|", true, on)).toBe("one");
    expect(press("> |one\n> two|", false, on)).toBe(">   one\n>   two");
    expect(press("- one\n\n  two|", true, on)).toBe("- one\n\ntwo");
  });
});
