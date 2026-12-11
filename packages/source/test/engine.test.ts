import { ensureSyntaxTree } from "@codemirror/language";
import { runScopeHandlers, type EditorView } from "@codemirror/view";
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
  const options = resolveOptions({ locale: "fa", ...opts, components });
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
    expect(engine.can("toggleDir")).toBe(false);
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

  it("removes the placeholder when an upload fails", async () => {
    const { engine, view, ctx } = mount("a");
    uploadAt(view, 1, [new File(["x"], "f.png", { type: "image/png" })], {
      features: ctx.options.features,
      pipeline: ctx.pipeline,
      canUpload: true,
      uploadFiles: () => Promise.reject(new Error("nope")),
      t: ctx.t,
      alive: () => true,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(engine.getValue()).toBe("a ");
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
