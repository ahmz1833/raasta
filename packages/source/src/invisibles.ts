import type { Extension } from "@codemirror/state";
import { Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { INVISIBLE_CHARS, INVISIBLE_RE } from "@raasta/core";

const marks = new Map<string, Decoration>();
function markFor(ch: string): Decoration {
  let deco = marks.get(ch);
  if (!deco) {
    const name = INVISIBLE_CHARS[ch] ?? "unknown";
    deco = Decoration.mark({ class: "rst-invisible", attributes: { "data-char": name } });
    marks.set(ch, deco);
  }
  return deco;
}

const matcher = new MatchDecorator({
  regexp: new RegExp(INVISIBLE_RE.source, "g"),
  decoration: (m) => markFor(m[0]),
});

/**
 * Show ZWNJ/ZWJ/LRM/RLM/NBSP and bidi controls.
 *
 * A mark (not a replacing widget) keeps the real character in the DOM: Arabic-script
 * shaping, copy, spellcheck and CodeMirror's bidi span computation stay exactly as
 * without the option, and cursor motion is untouched. The glyph is drawn by an
 * absolutely positioned pseudo-element (see theme), so it adds no advance width.
 */
export function invisiblesExtension(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = matcher.createDeco(view);
      }
      update(u: ViewUpdate) {
        this.decorations = matcher.updateDeco(u, this.decorations);
      }
    },
    { decorations: (v) => v.decorations },
  );
}
