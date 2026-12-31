import { vi } from "vitest";
import { EditorState, NodeSelection, TextSelection, type Plugin } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { Fragment, type Node as PMNode } from "prosemirror-model";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";
import { history } from "prosemirror-history";
import {
  createComponentRegistry,
  createTranslator,
  resolveOptions,
  type EditorOptions,
  type EngineContext,
  type MdxComponentSpec,
  type ResolvedEditorOptions,
} from "@raasta/core";
import { testOptions } from "../../../../core/test/options.js";
import { schema } from "../../schema.js";
import type { WysiwygPluginContext } from "../contract.js";
import { createUxPlugins, reconfigureTransaction } from "../index.js";

export { schema };
const n = schema.nodes;

export const txt = (s: string, marks: string[] = []) => schema.text(s, marks.map((m) => schema.marks[m]!.create()));
const kids = (c: Array<PMNode | string>) => c.map((x) => (typeof x === "string" ? schema.text(x) : x));
export const p = (...c: Array<PMNode | string>) => n.paragraph!.create(null, kids(c));
export const pd = (dir: string, ...c: Array<PMNode | string>) => n.paragraph!.create({ dir }, kids(c));
export const h = (level: number, ...c: Array<PMNode | string>) => n.heading!.create({ level }, kids(c));
export const ul = (...items: PMNode[]) => n.bullet_list!.create(null, items);
export const li = (...c: PMNode[]) => n.list_item!.create(null, c);
export const bq = (...c: PMNode[]) => n.blockquote!.create(null, c);
export const code = (s: string, lang = "") => n.code_block!.create({ lang }, s ? schema.text(s) : null);
export const td = (...c: Array<PMNode | string>) => n.table_cell!.create(null, kids(c));
export const th = (...c: Array<PMNode | string>) => n.table_header!.create(null, kids(c));
export const tr = (...cells: PMNode[]) => n.table_row!.create(null, cells);
export const table = (...rows: PMNode[]) => n.table!.create(null, rows);
export const doc = (...c: PMNode[]) => n.doc!.create(null, c);

export interface Harness {
  ctx: WysiwygPluginContext;
  engine: EngineContext;
  setOptions(o: EditorOptions): void;
  options(): ResolvedEditorOptions;
}

export function makeCtx(opts: EditorOptions = {}, components: MdxComponentSpec[] = []): Harness {
  let input = testOptions({ locale: "fa", ...opts, components });
  let options = resolveOptions(input);
  const registry = createComponentRegistry(components);
  const engine = {
    get options() {
      return options;
    },
    pipeline: {},
    registry,
    t: (key: string, params?: Record<string, string | number>) => createTranslator(options.messages)(key, params),
    onChange: vi.fn(),
    onSelectionChange: vi.fn(),
    onFocus: vi.fn(),
    onBlur: vi.fn(),
    requestMode: vi.fn(),
    uploadFiles: vi.fn(async () => []),
    pickAssets: vi.fn(async () => null),
    editor: {},
  } as unknown as EngineContext;
  const ctx: WysiwygPluginContext = {
    schema,
    engine,
    getOptions: () => options,
    // Minimal stand-in for the bridge: one paragraph per non-empty line.
    parseMarkdown: (md) =>
      Fragment.from(
        md
          .split(/\n+/)
          .filter(Boolean)
          .map((line) => n.paragraph!.create(null, schema.text(line))),
      ),
    serializeSlice: () => "",
    lineAtPos: () => 1,
  };
  return {
    ctx,
    engine,
    setOptions(o) {
      input = { ...input, ...o, features: { ...input.features, ...o.features }, chrome: { ...input.chrome, ...o.chrome } };
      options = resolveOptions(input);
      // Simulate a host that already carries the upcoming `format` option.
      if ((o as { format?: string }).format) (options as { format?: string }).format = (o as { format?: string }).format;
    },
    options: () => options,
  };
}

export interface TestView {
  view: EditorView;
  h: Harness;
  type(text: string): void;
  press(key: string, mods?: { shift?: boolean; ctrl?: boolean; alt?: boolean; repeat?: boolean; keyCode?: number }): boolean;
  text(): string;
  destroy(): void;
}

/** `cursor`: absolute position, or "end" of the first textblock. */
export function makeView(
  d: PMNode,
  opts: { options?: EditorOptions; components?: MdxComponentSpec[]; cursor?: number; select?: [number, number]; node?: number; harness?: Harness } = {},
): TestView {
  const harness = opts.harness ?? makeCtx(opts.options, opts.components);
  const plugins: Plugin[] = [...createUxPlugins(harness.ctx), keymap(baseKeymap), history()];
  let state = EditorState.create({ doc: d, plugins });
  if (opts.select) state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, ...opts.select)));
  else if (opts.node != null) state = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, opts.node)));
  else if (opts.cursor != null) state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, opts.cursor)));
  const host = document.createElement("div");
  host.className = "rst-editor";
  document.body.appendChild(host);
  const view = new EditorView(host, { state });
  const tv: TestView = {
    view,
    h: harness,
    type(text) {
      for (const ch of [...text]) {
        const { from, to } = view.state.selection;
        const deflt = () => view.state.tr.insertText(ch, from, to);
        const handled = view.someProp("handleTextInput", (f) => f(view, from, to, ch, deflt));
        if (!handled) view.dispatch(deflt());
      }
    },
    press(key, mods = {}) {
      const event = new KeyboardEvent("keydown", {
        key,
        shiftKey: !!mods.shift,
        ctrlKey: !!mods.ctrl,
        altKey: !!mods.alt,
        repeat: !!mods.repeat,
        bubbles: true,
        cancelable: true,
      });
      if (mods.keyCode) Object.defineProperty(event, "keyCode", { value: mods.keyCode });
      return !!view.someProp("handleKeyDown", (f) => f(view, event));
    },
    text: () => view.state.doc.textBetween(0, view.state.doc.content.size, "\n", "￼"),
    destroy() {
      view.destroy();
      host.remove();
    },
  };
  return tv;
}

export function reconfigure(tv: TestView): void {
  const t = reconfigureTransaction(tv.view.state, tv.h.ctx);
  if (t) tv.view.dispatch(t);
}

/** Cursor position at the end of the textblock whose index (in document order) is `i`. */
export function endOfTextblock(d: PMNode, i = 0): number {
  let count = 0;
  let found = -1;
  d.descendants((node, pos) => {
    if (found >= 0) return false;
    if (node.isTextblock) {
      if (count === i) found = pos + 1 + node.content.size;
      count++;
      return false;
    }
    return true;
  });
  return found;
}
