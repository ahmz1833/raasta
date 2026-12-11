import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createComponentRegistry,
  createPipeline,
  createTranslator,
  pipelineOptionsFrom,
  resolveOptions,
  type EditorEngine,
  type EditorOptions,
  type EngineContext,
} from "@raasta/core";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { Slice } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import { createWysiwygEngine } from "./engine.js";
import { cleanPastedHtml, looksLikeMarkdown, normalizePastedSlice } from "./plugins/paste.js";
import { schema } from "./schema.js";

beforeAll(() => {
  // jsdom lacks layout; CodeMirror measures ranges.
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
});

const engines: EditorEngine[] = [];
afterEach(() => {
  while (engines.length) engines.pop()!.destroy();
  document.body.innerHTML = "";
});

function setup(value: string, options: EditorOptions = {}) {
  const resolved = resolveOptions({
    components: [
      { name: "Alert", kind: "flow", hasChildren: true, props: { type: { type: "enum", options: ["info", "warning"] } } },
      {
        name: "Video",
        kind: "flow",
        hasChildren: false,
        props: { src: { type: "url", required: true } },
        render: (c) => `<figure><img src="x" onerror="alert(1)"><figcaption>${String(c.props.src)}</figcaption><script>bad()</script></figure>`,
      },
    ],
    ...options,
  });
  const events = { change: 0, selection: 0, modes: [] as string[] };
  const ctx: EngineContext = {
    options: resolved,
    pipeline: createPipeline(pipelineOptionsFrom(resolved)),
    registry: createComponentRegistry(resolved.components),
    t: createTranslator(resolved.messages),
    onChange: () => events.change++,
    onSelectionChange: () => events.selection++,
    onFocus: () => {},
    onBlur: () => {},
    requestMode: (m) => events.modes.push(m),
    uploadFiles: vi.fn(async (files: File[]) => files.map((f) => ({ url: `https://cdn/${f.name}`, mime: f.type }))),
    pickAssets: async () => null,
    editor: undefined as never,
  };
  const parent = document.createElement("div");
  document.body.append(parent);
  const engine = createWysiwygEngine(parent, value, ctx);
  engines.push(engine);
  const view = (engine as unknown as { view: EditorView }).view;
  return { engine, ctx, events, parent, view };
}

const DOC = `---
title: آزمون
---

# عنوان

پاراگراف **پررنگ** با $x^2$ و <span>خام</span>.

\`\`\`js
const a = 1;
\`\`\`

$$
\\frac{1}{2}
$$

> [!tip] نکته
> متن

- [ ] کار

<Alert type="info">
  داخل
</Alert>

<Video src="https://example.com/v.mp4" />

![تصویر](https://example.com/a.png)
`;

describe("wysiwyg engine", () => {
  it("mounts the DOM contract and returns the input byte-identically", () => {
    const { engine, parent } = setup(DOC);
    expect(engine.kind).toBe("wysiwyg");
    const pm = parent.querySelector(".rst-wysiwyg .ProseMirror[contenteditable]")!;
    expect(pm).toBeTruthy();
    expect(pm.getAttribute("dir")).toBe("rtl");
    expect(pm.getAttribute("aria-label")).toBeTruthy();
    expect(parent.querySelector('.rst-island[data-island="code"] .cm-editor')).toBeTruthy();
    expect(parent.querySelector('.rst-island[data-island="math"] .cm-editor')).toBeTruthy();
    expect(parent.querySelector('.rst-island[data-island="frontmatter"] .cm-editor')).toBeTruthy();
    expect(parent.querySelector(".rst-math-inline .katex")).toBeTruthy();
    expect(parent.querySelector('.rst-raw-inline[data-raw-inline="jsx"]')).toBeTruthy();
    expect(parent.querySelector('.rst-component[data-component="Alert"] .rst-component-children p')).toBeTruthy();
    expect(parent.querySelector('.rst-task-item input[type="checkbox"]')).toBeTruthy();
    expect(engine.getValue()).toBe(DOC);
  });

  it("sanitizes string render() output", () => {
    const { parent } = setup(DOC);
    const video = parent.querySelector('.rst-component[data-component="Video"]')!;
    expect(video.querySelector("figcaption")!.textContent).toBe("https://example.com/v.mp4");
    expect(video.querySelector("script")).toBeNull();
    expect(video.querySelector("img")!.hasAttribute("onerror")).toBe(false);
  });

  it("edits re-serialize only the edited block and fire onChange", () => {
    const { engine, view, events } = setup(DOC);
    let pos = -1;
    view.state.doc.descendants((n, p) => {
      if (pos < 0 && n.isText && n.text === "عنوان") pos = p;
    });
    view.dispatch(view.state.tr.insertText("سرتیتر", pos, pos + "عنوان".length));
    expect(events.change).toBe(1);
    expect(engine.getValue()).toBe(DOC.replace("# عنوان", "# سرتیتر"));
  });

  it("executes commands through the UX module", () => {
    const { engine, view } = setup("سلام دنیا\n");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 5)));
    expect(engine.can("bold")).toBe(true);
    expect(engine.exec("bold")).toBe(true);
    expect(engine.getValue()).toBe("**سلام** دنیا\n");
    expect(engine.exec("undo")).toBe(true);
    expect(engine.getValue()).toBe("سلام دنیا\n");
  });

  it("insertMarkdown merges inline snippets and inserts blocks", () => {
    const { engine, view } = setup("الف\n");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    engine.insertMarkdown("**ب**");
    expect(engine.getValue()).toBe("ا**ب**لف\n");
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    engine.insertMarkdown("## تیتر\n\n- مورد");
    expect(engine.getValue()).toContain("## تیتر");
    expect(engine.getValue()).toContain("- مورد");
  });

  it("insertText inserts at the selection", () => {
    const { engine, view } = setup("الف\n");
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    engine.insertText("‌ها");
    expect(engine.getValue()).toBe("الف‌ها\n");
  });

  it("setValue without history rebuilds; with history applies a minimal diff", () => {
    const { engine, view, events } = setup("الف\n\nب\n\nج\n");
    engine.setValue("# جدید\n", { addToHistory: false });
    expect(engine.getValue()).toBe("# جدید\n");
    engine.setValue("الف\n\nب\n\nج\n", { addToHistory: false });
    const [a, , c] = [view.state.doc.child(0), view.state.doc.child(1), view.state.doc.child(2)];
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.doc.content.size - 1)));
    const changes = events.change;
    engine.setValue("_الف_\n\nب تغییر\n\nج\n");
    expect(events.change).toBe(changes);
    expect(engine.getValue()).toBe("_الف_\n\nب تغییر\n\nج\n");
    expect(view.state.doc.child(2)).toBe(c);
    expect(view.state.doc.child(0)).not.toBe(a);
    expect(view.state.selection.from).toBe(view.state.doc.content.size - 1);
    // A later local edit keeps external bytes of untouched blocks.
    view.dispatch(view.state.tr.insertText("!", view.state.doc.content.size - 1));
    expect(engine.getValue()).toBe("_الف_\n\nب تغییر\n\nج!\n");
    expect(engine.exec("undo")).toBe(true);
    expect(engine.getValue()).toBe("_الف_\n\nب تغییر\n\nج\n");
  });

  it("keeps unparseable content as a raw island", () => {
    const { engine, view } = setup("# x\n\n<Broken\n");
    expect(view.state.doc.firstChild!.type.name).toBe("raw_block");
    expect(engine.getValue()).toBe("# x\n\n<Broken\n");
  });

  it("maps lines for selection info and cursor placement", () => {
    const { engine, view } = setup("# الف\n\nب\n\nج\n");
    engine.setCursorLine(5);
    expect(view.state.selection.$from.parent.textContent).toBe("ج");
    expect(engine.getSelectionInfo().line).toBe(5);
    expect(engine.getTopLine()).toBe(1);
  });

  it("applies readOnly live and requests mode switches", () => {
    const { engine, view, ctx, events } = setup("الف\n");
    engine.updateOptions({ ...ctx.options, readOnly: true });
    expect(view.editable).toBe(false);
    expect(engine.exec("bold")).toBe(false);
    engine.updateOptions({ ...ctx.options, readOnly: false });
    expect(view.editable).toBe(true);
    view.someProp("handleKeyDown", (f) => f(view, new KeyboardEvent("keydown", { key: "/", ctrlKey: true })));
    expect(events.modes).toContain("source");
  });

  it("shows the placeholder on an empty document", () => {
    const { parent } = setup("", { placeholder: "بنویسید" });
    const p = parent.querySelector(".rst-placeholder")!;
    expect(p.getAttribute("data-placeholder")).toBe("بنویسید");
  });

  it("forwards island edits as transactions and syncs PM changes into CodeMirror", () => {
    const { engine, view, parent } = setup("```js\na\n```\n");
    let pos = 0;
    view.state.doc.forEach((n, p) => {
      if (n.type.name === "code_block") pos = p;
    });
    view.dispatch(view.state.tr.insertText("bc", pos + 2));
    const cm = parent.querySelector(".rst-island .cm-content")!;
    expect(cm.textContent).toBe("abc");
    expect(engine.getValue()).toBe("```js\nabc\n```\n");
    view.dispatch(view.state.tr.setNodeAttribute(pos, "lang", "ts"));
    expect((parent.querySelector(".rst-island-lang") as HTMLInputElement).value).toBe("ts");
  });

  it("opens the inline math editor on node selection and commits live", () => {
    const { engine, view, parent } = setup("فرمول $x$ اینجا\n");
    let pos = 0;
    view.state.doc.descendants((n, p) => {
      if (n.type.name === "math_inline") pos = p;
    });
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    const input = parent.querySelector<HTMLInputElement>(".rst-math-inline-input")!;
    expect(input).toBeTruthy();
    input.value = "y^2";
    input.dispatchEvent(new Event("input"));
    expect(engine.getValue()).toBe("فرمول $y^2$ اینجا\n");
    expect(parent.querySelector(".rst-math-inline-input")).toBe(input);
  });

  it("toggles task items", () => {
    const { engine, parent } = setup("- [ ] کار\n");
    parent.querySelector<HTMLInputElement>(".rst-task-item input")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(engine.getValue()).toBe("- [x] کار\n");
  });

  it("applies component props from the props form", () => {
    const { engine, parent } = setup('<Alert type="info">\n  داخل\n</Alert>\n');
    parent.querySelector<HTMLButtonElement>(".rst-component-props-button")!.click();
    const select = parent.querySelector<HTMLSelectElement>('.rst-prop-field[data-prop="type"] select')!;
    select.value = "warning";
    parent.querySelector<HTMLFormElement>(".rst-props-form")!.requestSubmit();
    expect(engine.getValue()).toContain('<Alert type="warning">');
    expect(engine.getValue()).toContain("داخل");
  });

  it("uploads pasted files through ctx.uploadFiles", async () => {
    const { engine, view, ctx } = setup("الف\n", { assets: { upload: async () => ({ url: "x" }) } });
    const file = new File(["x"], "عکس.png", { type: "image/png" });
    const data = { files: [file], getData: () => "", types: ["Files"] };
    const event = Object.assign(new Event("paste"), { clipboardData: data });
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    const handled = view.someProp("handlePaste", (f) => f(view, event as ClipboardEvent, Slice.empty));
    expect(handled).toBe(true);
    await vi.waitFor(() => expect(engine.getValue()).toBe("الف![عکس](https://cdn/عکس.png)\n"));
    expect(ctx.uploadFiles).toHaveBeenCalledWith([file]);
  });
});

describe("paste helpers", () => {
  it("strips Word / Google Docs / Telegram bloat", () => {
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>p{}</style></head><body><!--StartFragment--><p class=MsoNormal dir=RTL style='mso-margin-top-alt:auto'><span lang=FA style='font-family:"B Nazanin";mso-ascii-font-family:Calibri'>متن <b>پررنگ</b><o:p></o:p></span></p><p class=MsoNormal><o:p>&nbsp;</o:p></p><!--EndFragment--></body></html>`;
    expect(cleanPastedHtml(word)).toBe('<p dir="rtl">متن <b>پررنگ</b></p>');
    const gdocs = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="rtl" style="line-height:1.38"><span style="font-weight:700;color:#000">مهم</span><span style="font-style:italic">کج</span></p></b>`;
    expect(cleanPastedHtml(gdocs)).toBe('<p dir="rtl"><strong>مهم</strong><em>کج</em></p>');
    const telegram = `<span class="text">سلام <img class="emoji" src="emoji/1f600.png" alt="😀"> دوست</span>`;
    expect(cleanPastedHtml(telegram)).toBe("سلام 😀 دوست");
  });

  it("detects Markdown in plain text", () => {
    expect(looksLikeMarkdown("# تیتر\nمتن")).toBe(true);
    expect(looksLikeMarkdown("- مورد\n- مورد")).toBe(true);
    expect(looksLikeMarkdown("متن **پررنگ**")).toBe(true);
    expect(looksLikeMarkdown("یک جمله‌ی ساده - بدون نشانه‌گذاری")).toBe(false);
  });

  it("normalizes prose but never code, links hrefs or raw islands", () => {
    const link = schema.marks.link!.create({ href: "https://x.com/ي" });
    const para = schema.nodes.paragraph!.create(null, [
      schema.text("كتاب ي ١٢ "),
      schema.text("كد", [schema.marks.code!.create()]),
      schema.text(" پيوند", [link]),
      schema.text("‌ها", [schema.marks.strong!.create()]),
      schema.nodes.raw_inline!.create({ format: "html", value: "<b>ي</b>" }),
    ]);
    const code = schema.nodes.code_block!.create(null, schema.text("ي ك"));
    const slice = normalizePastedSlice(new Slice(schema.nodes.doc!.create(null, [para, code]).content, 0, 0), "persian");
    const out = slice.content.firstChild!;
    const texts: string[] = [];
    out.forEach((n) => texts.push(n.isText ? n.text! : n.attrs.value));
    expect(texts).toEqual(["کتاب ی ۱۲ ", "كد", " پیوند", "‌ها", "<b>ي</b>"]);
    expect(out.child(2).marks[0]!.attrs.href).toBe("https://x.com/ي");
    expect(slice.content.child(1).textContent).toBe("ي ك");
  });
});
