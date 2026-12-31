import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import type { Tree } from "@lezer/common";
import { createComponentRegistry, en, createTranslator, type FeatureFlags, type MdxComponentSpec } from "@raasta/core";
import { TEST_FEATURES } from "../../core/test/options.js";
import type { CommandEnv } from "../src/commands.js";
import { markdownSupport } from "../src/language.js";

export const M = "\u2038";

export function mkState(doc: string, features: Partial<FeatureFlags> = {}, cursor?: number | [number, number]): EditorState {
  // `‸` markers in the doc mark the selection (cursor, or a range between two markers).
  let text = doc;
  let selection: EditorSelection | undefined;
  if (cursor === undefined && doc.includes(M)) {
    const a = doc.indexOf(M);
    const b = doc.indexOf(M, a + 1);
    if (b >= 0) {
      text = doc.slice(0, a) + doc.slice(a + 1, b) + doc.slice(b + 1);
      selection = EditorSelection.single(a, b - 1);
    } else {
      text = doc.slice(0, a) + doc.slice(a + 1);
      selection = EditorSelection.single(a);
    }
  } else if (cursor !== undefined) {
    selection = typeof cursor === "number" ? EditorSelection.single(cursor) : EditorSelection.single(cursor[0], cursor[1]);
  }
  const state = EditorState.create({
    doc: text,
    selection,
    extensions: [markdownSupport({ ...TEST_FEATURES, ...features })],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return state;
}

export function fullTree(state: EditorState): Tree {
  return ensureSyntaxTree(state, state.doc.length, 5000)!;
}

export function apply(state: EditorState, spec: TransactionSpec | null): EditorState {
  if (!spec) throw new Error("command returned null");
  const next = state.update(spec).state;
  ensureSyntaxTree(next, next.doc.length, 5000);
  return next;
}

/** Document with the main selection marked by `‸` (cursor) or `‸…‸` (range). */
export function show(state: EditorState): string {
  const { from, to } = state.selection.main;
  const d = state.doc.toString();
  return from === to ? d.slice(0, from) + M + d.slice(from) : d.slice(0, from) + M + d.slice(from, to) + M + d.slice(to);
}

export const components: MdxComponentSpec[] = [
  {
    name: "Callout",
    kind: "flow",
    hasChildren: true,
    label: { en: "Callout", fa: "کادر" },
    props: {
      type: { type: "enum", options: ["info", "warning"], required: true },
      title: { type: "string" },
    },
  },
  { name: "Badge", kind: "text", hasChildren: true, props: { tone: { type: "enum", options: ["red", "green"] } } },
  {
    name: "Video",
    kind: "flow",
    hasChildren: false,
    props: { src: { type: "url", required: true }, autoplay: { type: "boolean" }, width: { type: "number" } },
  },
];

export function env(features: Partial<FeatureFlags> = {}): CommandEnv {
  return {
    t: createTranslator(en),
    features: { ...TEST_FEATURES, ...features },
    registry: createComponentRegistry(components),
  };
}
