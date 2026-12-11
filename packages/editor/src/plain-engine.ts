import { detectLineDirection, ZWNJ, type EditorEngine, type EngineFactory, type SelectionInfo } from "@raasta/core";

/**
 * Minimal `<textarea>` engine. Used only when an engine package is unavailable (e.g. a
 * custom build without CodeMirror) so the shell still edits text instead of crashing.
 */
export const createPlainEngine: EngineFactory = (parent, value, ctx) => {
  const doc = parent.ownerDocument;
  const dom = doc.createElement("div");
  dom.className = "rst-source rst-plain";
  const ta = doc.createElement("textarea");
  ta.className = "rst-plain-input";
  ta.value = value;
  ta.spellcheck = ctx.options.features.spellcheck;
  ta.readOnly = ctx.options.readOnly;
  ta.dir = "auto";
  ta.setAttribute("aria-label", ctx.t("editor.label"));
  dom.append(ta);
  parent.append(dom);
  let original = value;
  let dirty = false;

  const lineAt = (pos: number) => ta.value.slice(0, pos).split("\n").length;
  const info = (): SelectionInfo => {
    const line = lineAt(ta.selectionStart);
    const text = ta.value.split("\n")[line - 1] ?? "";
    const s = ta.selectionStart;
    return {
      line,
      dir: detectLineDirection(text) ?? ctx.options.dir,
      dirOverride: "auto",
      empty: ta.selectionStart === ta.selectionEnd,
      active: {},
      selectedChars: Math.abs(ta.selectionEnd - ta.selectionStart),
      nearZwnj: ta.value[s - 1] === ZWNJ || ta.value[s] === ZWNJ,
    };
  };
  const insert = (text: string) => {
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
    dirty = true;
    ctx.onChange();
  };
  ta.addEventListener("input", () => {
    dirty = true;
    ctx.onChange();
    ctx.onSelectionChange(info());
  });
  ta.addEventListener("select", () => ctx.onSelectionChange(info()));
  ta.addEventListener("keyup", () => ctx.onSelectionChange(info()));
  ta.addEventListener("focus", () => ctx.onFocus());
  ta.addEventListener("blur", () => ctx.onBlur());

  const engine: EditorEngine = {
    kind: "source",
    dom,
    getValue: () => (dirty ? ta.value : original),
    setValue(v) {
      original = v;
      dirty = false;
      ta.value = v;
      ctx.onChange();
    },
    focus: () => ta.focus(),
    hasFocus: () => doc.activeElement === ta,
    exec(command) {
      if (command === "insertZwnj") {
        insert(ZWNJ);
        return true;
      }
      return false;
    },
    can: (command) => command === "insertZwnj",
    getSelectionInfo: info,
    getTopLine: () => 1 + Math.floor(ta.scrollTop / (parseFloat(getComputedStyle(ta).lineHeight) || 20)),
    scrollToLine(line) {
      ta.scrollTop = (line - 1) * (parseFloat(getComputedStyle(ta).lineHeight) || 20);
    },
    setCursorLine(line) {
      const lines = ta.value.split("\n");
      let pos = 0;
      for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i]!.length + 1;
      ta.setSelectionRange(pos, pos);
    },
    insertText: insert,
    insertMarkdown: insert,
    updateOptions(o) {
      ta.readOnly = o.readOnly;
      ta.spellcheck = o.features.spellcheck;
    },
    destroy: () => dom.remove(),
  };
  return engine;
};
