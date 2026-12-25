import { EditorSelection, StateEffect, StateField, Text, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import {
  createFindMatcher,
  findMatchIndex,
  MAX_FIND_MATCHES,
  stepFindMatch,
  type EngineFind,
  type FindMatch,
  type FindQuery,
  type FindState,
} from "@raasta/core";

const setQuery = StateEffect.define<FindQuery | null>();

interface Found {
  matches: FindMatch[];
  highlights: DecorationSet;
  valid: boolean;
}

const mark = Decoration.mark({ class: "rst-find-match" });
const currentMark = Decoration.mark({ class: "rst-find-current" });

function search(state: EditorState, query: FindQuery | null, limit?: number): FindMatch[] | null {
  const matcher = query && createFindMatcher(query);
  // Positions count every line break as one character, whatever the document's own line ending is.
  return query ? (matcher?.(state.doc.sliceString(0, state.doc.length, "\n"), limit) ?? null) : [];
}

function insertion(match: FindMatch): { from: number; to: number; insert: Text } {
  return { from: match.from, to: match.to, insert: Text.of(match.insert.split("\n")) };
}

export class SourceFind implements EngineFind {
  /** Kept here so that it survives a reset of the editor state. */
  private query: FindQuery | null = null;

  private readonly field = StateField.define<Found>({
    create: (state) => this.run(state),
    update: (value, tr) => (tr.docChanged || tr.effects.some((e) => e.is(setQuery)) ? this.run(tr.state) : value),
    provide: (field) => [
      EditorView.decorations.from(field, (found) => found.highlights),
      EditorView.decorations.compute([field, "selection"], (state) => {
        const { from, to } = state.selection.main;
        return findMatchIndex(state.field(field).matches, from, to)
          ? Decoration.set(currentMark.range(from, to))
          : Decoration.none;
      }),
    ],
  });

  constructor(private readonly view: () => EditorView) {}

  private run(state: EditorState): Found {
    const matches = search(state, this.query, MAX_FIND_MATCHES);
    return {
      matches: matches ?? [],
      highlights: Decoration.set((matches ?? []).map((m) => mark.range(m.from, m.to))),
      valid: !!matches,
    };
  }

  extension(): Extension {
    return this.field;
  }

  setQuery(query: FindQuery | null): void {
    this.query = query;
    this.view().dispatch({ effects: setQuery.of(query) });
  }

  getState(): FindState {
    const { state } = this.view();
    const { matches, valid } = state.field(this.field);
    const { from, to } = state.selection.main;
    return { total: matches.length, current: findMatchIndex(matches, from, to), valid };
  }

  move(dir: -1 | 0 | 1): void {
    const view = this.view();
    const match = stepFindMatch(view.state.field(this.field).matches, view.state.selection.main, dir);
    if (!match) return;
    const selection = EditorSelection.single(match.from, match.to);
    // Leaves room for the find box, which covers the top of the text.
    const yMargin = Math.min(140, view.scrollDOM.clientHeight / 3);
    view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.main, { y: "nearest", yMargin }) });
  }

  replace(): void {
    const view = this.view();
    if (view.state.readOnly) return;
    const { current } = this.getState();
    const match = view.state.field(this.field).matches[current - 1];
    if (match) {
      const change = insertion(match);
      view.dispatch({
        changes: change,
        selection: EditorSelection.cursor(match.from + change.insert.length),
        userEvent: "input.replace",
      });
    }
    this.move(0);
  }

  replaceAll(): void {
    const view = this.view();
    if (view.state.readOnly) return;
    const changes = (search(view.state, this.query) ?? []).map(insertion);
    if (changes.length) view.dispatch({ changes, userEvent: "input.replace.all" });
  }

  selectedText(): string {
    const { state } = this.view();
    const { from, to } = state.selection.main;
    const text = state.sliceDoc(from, to);
    return /[\r\n]/.test(text) ? "" : text;
  }
}
