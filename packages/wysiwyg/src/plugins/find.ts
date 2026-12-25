import {
  createFindMatcher,
  findMatchIndex,
  MAX_FIND_MATCHES,
  stepFindMatch,
  type EngineFind,
  type FindMatch,
  type FindMatcher,
  type FindQuery,
  type FindState,
} from "@raasta/core";
import { closeHistory } from "prosemirror-history";
import type { Node as PMNode } from "prosemirror-model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { revealInIsland } from "../nodeviews/code-island.js";

interface Found {
  matches: FindMatch[];
  highlights: DecorationSet;
  decorations: DecorationSet;
  valid: boolean;
}

/**
 * Text between images, formulas, line breaks and other nodes that are not text. Each piece is
 * searched alone, so that replacing a match can never delete one of those nodes.
 */
function textRuns(block: PMNode, start: number): Array<{ text: string; from: number }> {
  const runs: Array<{ text: string; from: number }> = [];
  block.descendants((node, pos) => {
    if (!node.isText) return;
    const last = runs[runs.length - 1];
    const from = start + pos;
    if (last && last.from + last.text.length === from) last.text += node.text!;
    else runs.push({ text: node.text!, from });
  });
  return runs;
}

function search(doc: PMNode, matcher: FindMatcher, limit = Infinity): FindMatch[] {
  const out: FindMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return out.length < limit;
    for (const run of textRuns(node, pos + 1)) {
      if (out.length >= limit) break;
      for (const m of matcher(run.text, limit - out.length)) {
        out.push({ ...m, from: m.from + run.from, to: m.to + run.from });
      }
    }
    return false;
  });
  return out;
}

/** The replacement keeps the formatting of the text it replaces. */
function applyMatch(tr: Transaction, { from, to, insert }: FindMatch): void {
  if (!insert) {
    tr.delete(from, to);
    return;
  }
  const marks = tr.doc.nodeAt(from)!.marks;
  // Only code keeps line breaks; in a heading or a table one would end the block.
  const text = tr.doc.resolve(from).parent.type.spec.code ? insert : insert.replace(/\n/g, " ");
  tr.replaceWith(from, to, tr.doc.type.schema.text(text, marks));
}

export class WysiwygFind implements EngineFind {
  private readonly key = new PluginKey<Found>("rst-find");
  /** Kept here so that it survives a reset of the editor state. */
  private query: FindQuery | null = null;

  constructor(private readonly view: () => EditorView) {}

  plugin(): Plugin {
    return new Plugin<Found>({
      key: this.key,
      state: {
        init: (_config, state) => this.run(state),
        apply: (tr, value, _old, state) => {
          if (tr.docChanged || tr.getMeta(this.key)) return this.run(state);
          return tr.selectionSet && value.matches.length ? this.markCurrent(state, value) : value;
        },
      },
      props: { decorations: (state) => this.key.getState(state)?.decorations },
    });
  }

  private run(state: EditorState): Found {
    const matcher = this.query && createFindMatcher(this.query);
    const matches = matcher ? search(state.doc, matcher, MAX_FIND_MATCHES) : [];
    const highlights = DecorationSet.create(
      state.doc,
      matches.map((m) => Decoration.inline(m.from, m.to, { class: "rst-find-match" }, { find: "match" })),
    );
    return this.markCurrent(state, { matches, highlights, decorations: highlights, valid: !this.query || !!matcher });
  }

  private markCurrent(state: EditorState, found: Found): Found {
    const { from, to } = state.selection;
    const decorations = findMatchIndex(found.matches, from, to)
      ? found.highlights.add(state.doc, [
          Decoration.inline(from, to, { class: "rst-find-current" }, { find: "current" }),
        ])
      : found.highlights;
    return { ...found, decorations };
  }

  private found(): Found {
    return this.key.getState(this.view().state)!;
  }

  setQuery(query: FindQuery | null): void {
    this.query = query;
    const view = this.view();
    view.dispatch(view.state.tr.setMeta(this.key, true));
  }

  getState(): FindState {
    const { matches, valid } = this.found();
    const { from, to } = this.view().state.selection;
    return { total: matches.length, current: findMatchIndex(matches, from, to), valid };
  }

  move(dir: -1 | 0 | 1): void {
    const view = this.view();
    const match = stepFindMatch(this.found().matches, view.state.selection, dir);
    if (!match) return;
    const focused = view.dom.matches(":focus-within");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, match.from, match.to)));
    // With the caret in a code block, only a new focus takes it out of there.
    if (focused) view.focus();
    // ProseMirror scrolls to the DOM selection only, which stays in the find box.
    const $from = view.state.doc.resolve(match.from);
    const island = view.nodeDOM($from.before());
    if (!revealInIsland(island, $from.parentOffset)) {
      view.dom.querySelector(".rst-find-current")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }

  replace(): void {
    const view = this.view();
    if (!view.editable) return;
    const match = this.found().matches[this.getState().current - 1];
    if (match) {
      const tr = closeHistory(view.state.tr);
      applyMatch(tr, match);
      tr.setSelection(TextSelection.create(tr.doc, match.from + match.insert.length));
      view.dispatch(tr);
    }
    this.move(0);
  }

  replaceAll(): void {
    const view = this.view();
    const matcher = this.query && createFindMatcher(this.query);
    if (!view.editable || !matcher) return;
    const matches = search(view.state.doc, matcher);
    if (!matches.length) return;
    const tr = closeHistory(view.state.tr);
    // Last to first, so that earlier positions stay correct.
    for (const match of matches.reverse()) applyMatch(tr, match);
    view.dispatch(tr);
  }

  selectedText(): string {
    const { doc, selection } = this.view().state;
    const { $from, $to, from, to } = selection;
    if (!$from.sameParent($to) || !$from.parent.isTextblock) return "";
    const text = doc.textBetween(from, to, "\n", "\n");
    return text.includes("\n") ? "" : text;
  }
}
