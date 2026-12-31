import { afterEach, describe, expect, it } from "vitest";
import * as source from "@raasta/source";
import * as wysiwyg from "@raasta/wysiwyg";
import { testOptions } from "../../core/test/options.js";
import { createEditor, editorCss, type EditorController } from "../src/index.js";

const ready = typeof source.createSourceEngine === "function" && typeof wysiwyg.createWysiwygEngine === "function";
const doc = `---
title: آزمایش
---

# سرفصل *اول*

متنی با \`code\` و $x^2$ و یک‌ نیم‌فاصله.

| ستون | col |
|---|:-:|
| یک | two |

<Note tone="info">
  داخل
</Note>
`;

let editor: EditorController | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.replaceChildren();
});

describe.skipIf(!ready)("with the real engines", () => {
  it("mounts each mode and round-trips untouched content byte-for-byte", () => {
    const host = document.createElement("div");
    document.body.append(host);
    editor = createEditor(host, testOptions({ value: doc, injectStyles: false }));
    expect(host.querySelector(".rst-wysiwyg .ProseMirror[contenteditable]")).not.toBeNull();
    expect(editor.setMode("source").ok).toBe(true);
    expect(host.querySelector(".rst-source .cm-editor .cm-content")).not.toBeNull();
    expect(editor.setMode("split").ok).toBe(true);
    expect(host.querySelector(".rst-preview .rst-content [data-source-line]")).not.toBeNull();
    expect(editor.setMode("wysiwyg").ok).toBe(true);
    expect(editor.getValue()).toBe(doc);
    expect(editor.isDirty()).toBe(false);
  });

  it("opens without any options", () => {
    const host = document.createElement("div");
    document.body.append(host);
    editor = createEditor(host);
    expect(host.querySelector(".rst-editor")).not.toBeNull();
    expect(editor.getValue()).toBe("");
  });

  it("includes engine CSS in editorCss", () => {
    expect(editorCss).toContain(".rst-source");
    expect(editorCss).toContain(".rst-wysiwyg");
  });

  it("edits through the engine update value and dirty state", () => {
    const host = document.createElement("div");
    document.body.append(host);
    editor = createEditor(host, testOptions({ value: "سلام", mode: "source", injectStyles: false }));
    editor.insertText("!");
    expect(editor.getValue()).not.toBe("سلام");
    expect(editor.isDirty()).toBe(true);
  });

  it("persists source view toggles across mode switches and toggles direction from statusbar", () => {
    const host = document.createElement("div");
    document.body.append(host);
    editor = createEditor(host, testOptions({ value: "سلام دنیا", mode: "source", injectStyles: false }));

    const optsBtn = host.querySelector<HTMLButtonElement>("button[data-command='sourceOptions']")!;
    optsBtn.click();
    host.querySelector<HTMLButtonElement>(".rst-menu[data-menu='source-options'] [data-command='toggleLineNumbers']")!.click();
    expect(editor.getOptions().features.sourceLineNumbers).toBe(false);

    expect(editor.setMode("wysiwyg").ok).toBe(true);
    expect(editor.setMode("source").ok).toBe(true);
    expect(editor.getOptions().features.sourceLineNumbers).toBe(false);

    const statusDir = host.querySelector<HTMLButtonElement>("button[data-status='dir']")!;
    statusDir.click();
    expect(editor.getValue().startsWith("\u200E")).toBe(true);
  });
});
