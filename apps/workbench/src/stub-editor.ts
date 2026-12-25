/**
 * Textarea-backed EditorController used with `?impl=stub` to self-test the workbench
 * (hooks, inspector, URL state, mock assets) independently of the real editor.
 */
import {
  createComponentRegistry,
  createPipeline,
  pipelineOptionsFrom,
  resolveOptions,
  type EditorController,
  type EditorEventMap,
  type EditorEventName,
  type EditorMode,
  type EditorOptions,
  type SelectionInfo,
} from "@raasta/core";

export function createStubEditor(target: HTMLElement, initial: EditorOptions = {}): EditorController {
  let options: EditorOptions = { ...initial };
  let resolved = resolveOptions(options);
  let mode: EditorMode = resolved.mode;
  let clean = resolved.value;
  const handlers = new Map<EditorEventName, Set<(p: unknown) => void>>();
  const emit = <E extends EditorEventName>(e: E, p: EditorEventMap[E]) => handlers.get(e)?.forEach((h) => h(p));

  const root = document.createElement("div");
  root.className = "rst-editor rst-stub";
  const ta = document.createElement("textarea");
  ta.style.cssText = "width:100%;min-height:16rem;box-sizing:border-box;font:inherit;unicode-bidi:plaintext;";
  ta.dir = "auto";
  ta.value = resolved.value;
  root.append(ta);
  target.append(root);

  const sync = () => {
    root.dataset.mode = mode;
    root.dataset.preset = resolved.presetName;
    root.dataset.dir = resolved.dir;
    ta.readOnly = resolved.readOnly;
  };
  sync();
  ta.addEventListener("input", () => emit("change", { value: ta.value, dirty: ta.value !== clean }));

  const pipeline = () => createPipeline({ ...pipelineOptionsFrom(resolved), registry: createComponentRegistry(resolved.components) });
  const selection = (): SelectionInfo => ({
    line: ta.value.slice(0, ta.selectionStart).split("\n").length,
    dir: resolved.dir,
    dirOverride: "auto",
    empty: ta.selectionStart === ta.selectionEnd,
    active: {},
    selectedChars: ta.selectionEnd - ta.selectionStart,
    nearZwnj: ta.value[ta.selectionStart - 1] === "‌" || ta.value[ta.selectionStart] === "‌",
  });

  const controller: EditorController = {
    root,
    getValue: () => ta.value,
    setValue(value, opts) {
      ta.value = value;
      if (opts?.markClean) clean = value;
      if (opts?.emit !== false) emit("change", { value, dirty: value !== clean });
    },
    getMode: () => mode,
    setMode(next, opts) {
      const diagnostics = pipeline().validate(ta.value);
      if (next === "wysiwyg" && mode !== "wysiwyg" && !opts?.force && diagnostics.some((d) => d.severity === "error")) {
        emit("modeBlocked", { requested: next, diagnostics });
        return { ok: false, mode, diagnostics };
      }
      const previous = mode;
      mode = next;
      sync();
      if (previous !== next) emit("modeChange", { mode, previous });
      return { ok: true, mode, diagnostics };
    },
    validate: () => pipeline().validate(ta.value),
    isDirty: () => ta.value !== clean,
    markClean: () => void (clean = ta.value),
    focus: () => ta.focus(),
    exec: () => false,
    can: () => false,
    insertText(text) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
      emit("change", { value: ta.value, dirty: true });
    },
    insertMarkdown(md) {
      controller.insertText(md);
    },
    getSelectionInfo: selection,
    getOptions: () => resolved,
    updateOptions(patch) {
      options = {
        ...options,
        ...patch,
        features: { ...options.features, ...patch.features },
        chrome: { ...options.chrome, ...patch.chrome },
        layout: { ...options.layout, ...patch.layout },
        value: ta.value,
      };
      resolved = resolveOptions(options);
      sync();
    },
    on(event, handler) {
      const set = handlers.get(event) ?? new Set();
      handlers.set(event, set);
      set.add(handler as (p: unknown) => void);
      return () => set.delete(handler as (p: unknown) => void);
    },
    openFind: () => false,
    getEngine: () => null,
    destroy() {
      emit("destroy", undefined);
      root.remove();
    },
  };
  ta.addEventListener("select", () => emit("selectionChange", selection()));
  ta.addEventListener("keyup", () => emit("selectionChange", selection()));
  return controller;
}
