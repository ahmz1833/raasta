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
import { EditorView as CMView } from "@codemirror/view";
import * as renderer from "@raasta/renderer";
import { testOptions } from "../../core/test/options.js";
import { createWysiwygEngine } from "./engine.js";
import { cleanPastedHtml, looksLikeMarkdown, normalizePastedSlice, sanitizePastedSlice } from "./plugins/paste.js";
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
  const resolved = resolveOptions(testOptions({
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
  }));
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
    expect(pm.getAttribute("dir")).toBe("ltr");
    expect(pm.getAttribute("lang")).toBe("en");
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

  it("setValue keeps the caret inside the paragraph that changed", () => {
    const { engine, view } = setup("# الف\n\nAlpha line here.\n\nپایان\n");
    const caret = () => {
      const { $head } = view.state.selection;
      const text = $head.parent.textContent;
      return `${text.slice(0, $head.parentOffset)}|${text.slice($head.parentOffset)}`;
    };
    engine.setCursorLine(3);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.from + 6)));
    expect(caret()).toBe("Alpha |line here.");
    engine.setValue("# الف\n\nxx Alpha line here.\n\nپایان\n");
    engine.setValue("# الف\n\nxx Alpha line **here**.\n\nپایان\n");
    expect(caret()).toBe("xx Alpha |line here.");
    engine.setValue("# الف\n\nxx Alpha line **here**, aaa.\n\nپایان\n");
    engine.setValue("# الف\n\nxx Alpha line **here**, aaaa.\n\nپایان\n");
    expect(caret()).toBe("xx Alpha |line here, aaaa.");
    expect(engine.getValue()).toBe("# الف\n\nxx Alpha line **here**, aaaa.\n\nپایان\n");
  });

  it("setValue reproduces structural changes exactly", () => {
    const docs = ["- a\n- b\n\nend\n", "- a\n  - b\n\nend\n", "> - a\n\nend\n", "a\n\nend\n", "", "| a | b |\n|---|---|\n| 1 | 2 |\n", "| a |\n|---|\n| 1 |\n\n```js\nx\n```\n"];
    const { engine, view } = setup("start\n");
    for (const from of docs)
      for (const to of docs) {
        engine.setValue(from);
        engine.setValue(to);
        expect(engine.getValue()).toBe(to);
        expect(view.state.doc.eq(setup(to).view.state.doc)).toBe(true);
      }
  });
  it("setValue can move the caret to the change", () => {
    const { engine, view } = setup("one two\n\nend\n");
    engine.setCursorLine(3);
    engine.setValue("one NEW two\n\nend\n", { revealChange: true });
    expect(view.state.selection.$head.parent.textContent.slice(0, view.state.selection.$head.parentOffset)).toBe("one NEW ");
  });
  it("routes undo and redo to the host history and keeps none itself", () => {
    const history = { undo: vi.fn(), redo: vi.fn(), canRedo: () => false };
    const { engine, view } = setup("متن\n", { history });
    engine.insertText("!");
    expect(engine.can("undo")).toBe(true);
    expect(engine.can("redo")).toBe(false);
    expect(history.undo).not.toHaveBeenCalled();
    expect(engine.exec("undo")).toBe(true);
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(history.undo).toHaveBeenCalledTimes(2);
    expect(history.redo).toHaveBeenCalledTimes(1);
    expect(engine.getValue()).toBe("!متن\n");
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

  it("renders sanitized Markdown HTML and keeps disabled HTML or unknown JSX literal", () => {
    const html = '<div onclick="bad()"><strong>Text</strong><script>bad()</script></div>';
    for (const rawHtml of [true, false]) {
      const { parent, engine } = setup(html, { format: "md", features: { rawHtml } });
      const preview = parent.querySelector<HTMLElement>(".rst-raw-preview")!;
      expect(preview.querySelector("script, [onclick]")).toBeNull();
      expect(!!preview.querySelector("strong")).toBe(rawHtml);
      if (!rawHtml) expect(preview.textContent).toContain(html);
      expect(engine.getValue()).toBe(html);
    }
    const unknown = '<NotRegistered name="Example" />';
    const { parent, engine } = setup(unknown);
    expect(parent.querySelector(".rst-raw-preview pre")?.textContent).toBe(unknown);
    expect(engine.getValue()).toBe(unknown);
  });

  it("debounces Mermaid edits and cancels renders on language, option and lifecycle changes", () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const mount = vi.spyOn(renderer, "mountMermaidDiagram").mockImplementation(() => cancel);
    try {
      const { engine, ctx, parent, view } = setup("~~~MeRmAiD\ngraph TD\n~~~\n", {
        theme: "auto",
        mermaidStyle: "neo",
        styleNonce: "test-nonce",
      });
      parent.dataset.theme = "dark";
      const preview = parent.querySelector<HTMLElement>(".rst-mermaid-preview")!;
      expect(preview).toBeTruthy();
      vi.advanceTimersByTime(180);
      expect(mount).toHaveBeenCalledWith(
        preview,
        "graph TD",
        expect.objectContaining({
          theme: "dark",
          mermaidStyle: "neo",
          styleNonce: "test-nonce",
          loadingMessage: ctx.t("mermaid.loading"),
          errorMessage: ctx.t("mermaid.error"),
        }),
      );
      preview.click();
      const cm = CMView.findFromDOM(parent.querySelector<HTMLElement>(".cm-editor")!)!;
      expect(cm.hasFocus).toBe(true);
      cm.dispatch({ changes: { from: 8, insert: "\nA" } });
      cm.dispatch({ changes: { from: 10, insert: "-->B" } });
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(mount).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(180);
      expect(mount.mock.lastCall?.[1]).toBe("graph TD\nA-->B");

      view.dispatch(view.state.tr.setNodeAttribute(0, "lang", "js"));
      expect(cancel).toHaveBeenCalledTimes(2);
      expect(preview.isConnected).toBe(false);
      view.dispatch(view.state.tr.setNodeAttribute(0, "lang", "mermaid"));
      engine.updateOptions({ ...ctx.options, features: { ...ctx.options.features, mermaid: false } });
      expect(parent.querySelector(".rst-mermaid-preview")).toBeNull();
      expect(engine.can("mermaid")).toBe(false);
      expect(engine.exec("mermaid")).toBe(false);
      vi.advanceTimersByTime(180);
      expect(mount).toHaveBeenCalledTimes(2);

      engine.updateOptions({ ...ctx.options, theme: "light" });
      vi.advanceTimersByTime(180);
      expect(mount.mock.lastCall?.[2]?.theme).toBe("light");
      view.dispatch(view.state.tr.insertText("C", 1));
      engine.destroy();
      vi.advanceTimersByTime(180);
      expect(mount).toHaveBeenCalledTimes(3);
      expect(cancel).toHaveBeenCalledTimes(3);
    } finally {
      mount.mockRestore();
      vi.useRealTimers();
    }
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

  it("keeps the native checkbox, list item and Markdown in sync on each click", () => {
    const { engine, parent, view, ctx } = setup("- عادی\n- [ ] کار\n");
    const item = parent.querySelector<HTMLElement>('ul[data-task-list="true"] > li.rst-task-item')!;
    const box = item.querySelector<HTMLInputElement>("input")!;
    const selection = view.state.selection.from;
    for (const checked of [true, false]) {
      box.click();
      expect(box.checked).toBe(checked);
      expect(item.dataset.checked).toBe(String(checked));
      expect(engine.getValue()).toBe(checked ? "- عادی\n- [x] کار\n" : "- عادی\n- [ ] کار\n");
      expect(view.state.selection.from).toBe(selection);
    }
    engine.updateOptions({ ...ctx.options, readOnly: true });
    const locked = parent.querySelector<HTMLInputElement>(".rst-task-check input")!;
    expect(locked.disabled).toBe(true);
    locked.click();
    expect(locked.checked).toBe(false);
    expect(engine.getValue()).toBe("- عادی\n- [ ] کار\n");
  });

  it("keeps task-list attributes current when converting an existing list", () => {
    const { engine, parent } = setup("- regular\n");
    expect(engine.exec("taskList")).toBe(true);
    expect(parent.querySelector("ul")!.dataset.taskList).toBe("true");
    expect(engine.exec("bulletList")).toBe(true);
    expect(parent.querySelector("ul")!.hasAttribute("data-task-list")).toBe(false);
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
    // Vitest's createObjectURL cannot read jsdom 31.3 blobs.
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
    const { engine, view, ctx } = setup("الف\n", { assets: { upload: async () => ({ url: "x" }) } });
    const file = new File(["x"], "عکس.png", { type: "image/png" });
    const data = { files: [file], getData: () => "", types: ["Files"] };
    const event = Object.assign(new Event("paste"), { clipboardData: data });
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    const handled = view.someProp("handlePaste", (f) => f(view, event as ClipboardEvent, Slice.empty));
    expect(handled).toBe(true);
    await vi.waitFor(() => expect(engine.getValue()).toBe("الف![عکس](https://cdn/عکس.png)\n"));
    expect(ctx.uploadFiles).toHaveBeenCalledWith([file]);
    createObjectURL.mockRestore();
  });
});

describe("paste helpers", () => {
  it("preserves Arabic kaf and yeh in URL labels, destinations and bare pasted URLs", () => {
    const { view } = setup("", { features: { normalizePersianOnPaste: true, pasteDigits: "persian" } });
    const url = "https://example.org/كتاب/ي123";
    const href = encodeURI(url);
    const event = new Event("paste") as ClipboardEvent;
    view.pasteHTML('<p>كتاب <a href="' + href + '">example.org/<em>كتاب/ي123</em></a>، <a href="' + href + '">پيوند</a></p>', event);
    expect(view.state.doc.textContent).toBe("کتاب example.org/كتاب/ي123، پیوند");
    expect(view.dom.querySelector("a")!.getAttribute("href")).toBe(href);
    view.pasteText(" يك " + url + "،كتاب", event);
    expect(view.state.doc.textContent).toContain(" یک " + url + "،کتاب");
  });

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

  it("drops unsafe hrefs, images and scripts from pasted HTML while keeping text", () => {
    const dirty = `<p>متن امن</p><img src="javascript:alert(1)" alt="bad"><img src="https://example.com/ok.png" onerror="x=1"><script>x=1</script><a href="javascript:alert(1)">پیوند بد</a><a href="https://example.com">پیوند خوب</a><svg onload="x=1"><text>s</text></svg><iframe src="javascript:1"></iframe>`;
    const cleaned = cleanPastedHtml(dirty);
    expect(cleaned).toContain("متن امن");
    expect(cleaned).toContain("پیوند بد");
    expect(cleaned).toContain('<a href="https://example.com">پیوند خوب</a>');
    expect(cleaned).toContain('<img src="https://example.com/ok.png">');
    expect(cleaned).not.toMatch(/javascript:|onerror|onload|<script|<svg|<iframe/i);
  });

  it("strips unsafe links, images and component URL props from pasted slices", () => {
    const { ctx } = setup("");
    const badLink = schema.marks.link!.create({ href: "javascript:alert(1)" });
    const goodLink = schema.marks.link!.create({ href: "https://example.com" });
    const para = schema.nodes.paragraph!.create(null, [
      schema.text("بد", [badLink, schema.marks.strong!.create()]),
      schema.text(" خوب", [goodLink]),
      schema.nodes.image!.create({ src: "javascript:alert(1)", alt: "x" }),
      schema.nodes.image!.create({ src: "data:image/svg+xml;charset=utf-8,%3Csvg/%3E", alt: "ok" }),
    ]);
    const video = schema.nodes.component_block!.create({ name: "Video", props: { src: "javascript:alert(1)", title: "t" } });
    const slice = sanitizePastedSlice(new Slice(schema.nodes.doc!.create(null, [para, video]).content, 0, 0), ctx.registry);
    const outPara = slice.content.child(0);
    expect(outPara.child(0).text).toBe("بد");
    expect(outPara.child(0).marks.map((m) => m.type.name)).toEqual(["strong"]);
    expect(outPara.child(1).marks.map((m) => m.type.name)).toEqual(["link"]);
    expect(outPara.childCount).toBe(3);
    expect(outPara.child(2).type.name).toBe("image");
    expect(outPara.child(2).attrs.src).toContain("data:image/svg+xml");
    const outVideo = slice.content.child(1);
    expect(outVideo.attrs.props).toEqual({ title: "t" });
  });
});

describe("phase 2 security, assets, copy, and CSP regressions", () => {
  it("neutralizes unsafe link, image, and component URLs in DOM while staying lossless", () => {
    const src = [
      "[بد۱](javascript:window.__xss=true)",
      "",
      "[بد۲](vbscript:window.__xss=true)",
      "",
      "[بد۳](data:text/html;base64,PHNjcmlwdD4=)",
      "",
      "[خوب](https://example.com)",
      "",
      "![تصویر بد](javascript:window.__xss=true)",
      "",
      '<Video src="javascript:window.__xss=true" />',
      "",
    ].join("\n");
    const { engine, parent } = setup(src);
    expect(engine.getValue()).toBe(src);
    const links = [...parent.querySelectorAll(".ProseMirror a")];
    expect(links).toHaveLength(4);
    for (const a of links.slice(0, 3)) {
      expect(a.hasAttribute("href")).toBe(false);
      expect(a.hasAttribute("data-unsafe-href")).toBe(true);
    }
    expect(links[3]!.getAttribute("href")).toBe("https://example.com");
    expect(links[3]!.hasAttribute("data-unsafe-href")).toBe(false);

    const img = parent.querySelector<HTMLImageElement>(".rst-image img")!;
    expect(img.hasAttribute("src")).toBe(false);
    expect(parent.querySelector(".rst-image")!.hasAttribute("data-unsafe-src")).toBe(true);

    const video = parent.querySelector('.rst-component[data-component="Video"]')!;
    expect(video.querySelector("figcaption")!.textContent).toBe("undefined");
  });

  it("resolves sync and async image preview URLs including SVG data URLs and falls back when safe", async () => {
    const svg = "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E";
    const { engine, parent } = setup("![نمونه](mock://samples/1.svg)\n", {
      assets: { resolvePreviewUrl: (u) => (u === "mock://samples/1.svg" ? svg : u) },
    });
    const img = parent.querySelector<HTMLImageElement>(".rst-image img")!;
    expect(img.getAttribute("src")).toBe(svg);
    expect(engine.getValue()).toBe("![نمونه](mock://samples/1.svg)\n");

    const asyncSetup = setup("![آسنکرون](mock://samples/2.svg)\n", {
      assets: { resolvePreviewUrl: async () => svg },
    });
    await vi.waitFor(() => {
      expect(asyncSetup.parent.querySelector<HTMLImageElement>(".rst-image img")!.getAttribute("src")).toBe(svg);
    });

    const fallbackSetup = setup("![بازگشت](https://example.com/pic.png)\n", {
      assets: { resolvePreviewUrl: async () => "javascript:alert(1)" },
    });
    await vi.waitFor(() => {
      expect(fallbackSetup.parent.querySelector<HTMLImageElement>(".rst-image img")!.getAttribute("src")).toBe("https://example.com/pic.png");
    });
  });

  it("serializes WYSIWYG clipboard text as Markdown without unnecessary bracket escapes", () => {
    const { view } = setup("**سلام** و [فهرست] و [پیوند](https://example.com)\n");
    const slice = view.state.doc.slice(0, view.state.doc.content.size);
    const text = view.someProp("clipboardTextSerializer", (fn) => fn(slice, view));
    expect(text).toBe("**سلام** و [فهرست] و [پیوند](https://example.com)");
  });

  it("passes styleNonce to every CodeMirror island and uses zero inline style attributes for tables", () => {
    const src = [
      "---",
      "title: x",
      "---",
      "",
      "```js",
      "const a = 1;",
      "```",
      "",
      "$$",
      "x^2",
      "$$",
      "",
      "<div className=\"box\">",
      "  raw",
      "</div>",
      "",
      "| الف | ب | ج |",
      "|:---|:---:|---:|",
      "| 1 | 2 | 3 |",
      "",
    ].join("\n");
    const { engine, ctx, parent } = setup(src, { styleNonce: "raasta-wb" });
    const editors = [...parent.querySelectorAll<HTMLElement>(".rst-island .cm-editor")];
    expect(editors).toHaveLength(4);
    for (const el of editors) {
      const cm = CMView.findFromDOM(el)!;
      expect(cm.state.facet(CMView.cspNonce)).toBe("raasta-wb");
    }
    expect(document.head.querySelector('style[nonce="raasta-wb"]')).toBeTruthy();
    const cells = [...parent.querySelectorAll(".ProseMirror th, .ProseMirror td")];
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) expect(cell.hasAttribute("style")).toBe(false);
    expect(parent.querySelectorAll('[data-align="left"]').length).toBe(2);
    expect(parent.querySelectorAll('[data-align="center"]').length).toBe(2);
    expect(parent.querySelectorAll('[data-align="right"]').length).toBe(2);

    engine.updateOptions({ ...ctx.options, styleNonce: "next-nonce" });
    for (const el of parent.querySelectorAll<HTMLElement>(".rst-island .cm-editor")) {
      expect(CMView.findFromDOM(el)!.state.facet(CMView.cspNonce)).toBe("next-nonce");
    }
    expect(document.head.querySelector('style[nonce="next-nonce"]')).toBeTruthy();
  });
});
