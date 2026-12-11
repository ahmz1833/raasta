import type { CommandId, EditorEngine, EngineContext, EngineFactory, SelectionInfo } from "@raasta/core";

export interface FakeEngine extends EditorEngine {
  ctx: EngineContext;
  initial: string;
  calls: Array<[string, ...unknown[]]>;
  /** Simulate a user edit. */
  type(next: string): void;
  /** What `getValue` returns once edited. */
  current: string;
  topLine: number;
}

export interface FakeFactories {
  source: EngineFactory;
  wysiwyg: EngineFactory;
  created: FakeEngine[];
  last(): FakeEngine;
}

export function fakeEngines(opts: { reserialize?: (v: string) => string } = {}): FakeFactories {
  const created: FakeEngine[] = [];
  const make =
    (kind: "source" | "wysiwyg"): EngineFactory =>
    (parent, value, ctx) => {
      const dom = parent.ownerDocument.createElement("div");
      dom.className = kind === "source" ? "rst-source" : "rst-wysiwyg";
      dom.dataset.fake = kind;
      parent.append(dom);
      let edited = false;
      const sel = (): SelectionInfo => ({
        line: 3,
        dir: "rtl",
        dirOverride: "auto",
        empty: true,
        active: { bold: true, heading: 2 },
        selectedChars: 0,
        nearZwnj: true,
      });
      const e: FakeEngine = {
        kind,
        dom,
        ctx,
        initial: value,
        calls: [],
        current: value,
        topLine: 1,
        // A WYSIWYG engine that re-serializes would change bytes; the controller must not ask unless edited.
        getValue: () => (edited ? e.current : opts.reserialize ? opts.reserialize(value) : value),
        setValue(v, o) {
          e.calls.push(["setValue", v, o]);
          e.current = v;
          edited = true;
          ctx.onChange();
        },
        focus: () => e.calls.push(["focus"]),
        hasFocus: () => false,
        exec(command: CommandId, args?: unknown) {
          e.calls.push(["exec", command, args]);
          return true;
        },
        can: (c) => c !== "redo",
        getSelectionInfo: sel,
        getTopLine: () => e.topLine,
        scrollToLine: (l) => e.calls.push(["scrollToLine", l]),
        setCursorLine: (l) => e.calls.push(["setCursorLine", l]),
        insertText: (t) => e.calls.push(["insertText", t]),
        insertMarkdown: (t) => e.calls.push(["insertMarkdown", t]),
        updateOptions: (o) => e.calls.push(["updateOptions", o.presetName]),
        getDiagnostics: kind === "source" ? () => ctx.pipeline.validate(e.getValue()) : undefined,
        destroy() {
          e.calls.push(["destroy"]);
          dom.remove();
        },
        type(next) {
          edited = true;
          e.current = next;
          ctx.onChange();
          ctx.onSelectionChange(sel());
        },
      };
      created.push(e);
      return e;
    };
  return { source: make("source"), wysiwyg: make("wysiwyg"), created, last: () => created[created.length - 1]! };
}

export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 40));
