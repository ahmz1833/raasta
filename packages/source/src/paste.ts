import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { normalizePastedText, type AssetRef, type FeatureFlags, type MdxPipeline } from "@raasta/core";
import { imageMarkdown } from "./commands.js";
import { inVerbatimContext } from "./syntax.js";

export interface PasteEnv {
  features: FeatureFlags;
  pipeline: MdxPipeline;
  canUpload: boolean;
  uploadFiles(files: File[]): Promise<AssetRef[]>;
  t(key: string, params?: Record<string, string | number>): string;
  /** False once the engine is destroyed (uploads may resolve later). */
  alive(): boolean;
}

/** Normalized text for a paste at `pos`, or null when it must be inserted verbatim. */
export function normalizePaste(state: EditorState, pos: number, text: string, env: Pick<PasteEnv, "features" | "pipeline">): string | null {
  if (!env.features.normalizePersianOnPaste) return null;
  const inCode = inVerbatimContext(state, pos);
  if (inCode) return null;
  const out = normalizePastedText(text, env.pipeline, { digits: env.features.pasteDigits }, { inCode });
  return out === text ? null : out;
}

/* ------------------------------------------------------------------ */
/* Upload placeholders                                                  */
/* ------------------------------------------------------------------ */

interface Placeholder {
  id: string;
  from: number;
  to: number;
}

const addPlaceholder = StateEffect.define<Placeholder>();
const dropPlaceholder = StateEffect.define<string>();

/** Tracks placeholder ranges through edits so concurrent typing never misplaces the final image. */
export const placeholders = StateField.define<Placeholder[]>({
  create: () => [],
  update(value, tr) {
    let next = tr.docChanged
      ? value.map((p) => ({ ...p, from: tr.changes.mapPos(p.from, 1), to: tr.changes.mapPos(p.to, -1) }))
      : value;
    for (const e of tr.effects) {
      if (e.is(addPlaceholder)) next = [...next, e.value];
      else if (e.is(dropPlaceholder)) next = next.filter((p) => p.id !== e.value);
    }
    return next;
  },
});

let seq = 0;

function isImage(file: File, ref?: AssetRef): boolean {
  return (ref?.mime ?? file.type ?? "").startsWith("image/") || (!file.type && !ref?.mime);
}

/** Insert one placeholder per file at `pos`, upload, then swap each placeholder for its final markup. */
export function uploadAt(view: EditorView, pos: number, files: File[], env: PasteEnv, replaceTo = pos): void {
  const items = files.map((file) => ({ file, id: `u${++seq}`, text: `![${env.t("source.uploading", { name: file.name })}]()` }));
  const doc = view.state.doc;
  const line = doc.lineAt(pos);
  const lead = pos > line.from && view.state.sliceDoc(pos - 1, pos) !== " " ? " " : "";
  let offset = pos + lead.length;
  const effects = items.map((it) => {
    const p = { id: it.id, from: offset, to: offset + it.text.length };
    offset = p.to + 1;
    return addPlaceholder.of(p);
  });
  const insert = lead + items.map((i) => i.text).join("\n");
  view.dispatch({
    changes: { from: pos, to: replaceTo, insert },
    effects,
    selection: { anchor: pos + insert.length },
    userEvent: "input.paste",
    scrollIntoView: true,
  });

  const settle = (id: string, replacement: string) => {
    if (!env.alive()) return;
    const ph = view.state.field(placeholders, false)?.find((p) => p.id === id);
    if (!ph) return;
    const current = view.state.sliceDoc(ph.from, ph.to);
    const expected = items.find((i) => i.id === id)!.text;
    const changes =
      current === expected
        ? { from: ph.from, to: ph.to + (replacement === "" && view.state.sliceDoc(ph.to, ph.to + 1) === "\n" ? 1 : 0), insert: replacement }
        : undefined;
    view.dispatch({ changes, effects: dropPlaceholder.of(id), userEvent: "input.paste" });
  };

  env.uploadFiles(files).then(
    (refs) => {
      items.forEach((it, i) => {
        const ref = refs[i];
        if (!ref) return settle(it.id, "");
        const alt = ref.alt ?? ref.name ?? it.file.name.replace(/\.[^.]+$/, "");
        const md = isImage(it.file, ref)
          ? imageMarkdown({ src: ref.url, alt, title: ref.title })
          : `[${(ref.name ?? it.file.name).replace(/[[\]]/g, "\\$&")}](${ref.url})`;
        settle(it.id, md);
      });
    },
    () => items.forEach((it) => settle(it.id, "")),
  );
}

function filesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  if (data.files?.length) for (const f of Array.from(data.files)) files.push(f);
  else if (data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  return files;
}

export function pasteExtension(env: () => PasteEnv): Extension {
  return [
    placeholders,
    EditorView.domEventHandlers({
      paste(event, view) {
        if (view.state.readOnly) return false;
        const e = env();
        const data = event.clipboardData;
        const files = e.canUpload ? filesFrom(data) : [];
        const text = data?.getData("text/plain") ?? "";
        // Spreadsheet/Office pastes carry both an image rendering and text; prefer the text.
        if (files.length && !text) {
          event.preventDefault();
          const { from, to } = view.state.selection.main;
          uploadAt(view, from, files, e, to);
          return true;
        }
        if (!text) return false;
        const normalized = normalizePaste(view.state, view.state.selection.main.from, text, e);
        if (normalized == null) return false;
        event.preventDefault();
        view.dispatch(
          view.state.update(view.state.replaceSelection(normalized), {
            userEvent: "input.paste",
            scrollIntoView: true,
          }),
        );
        return true;
      },
      drop(event, view) {
        if (view.state.readOnly) return false;
        const e = env();
        if (!e.canUpload) return false;
        const files = filesFrom(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
        uploadAt(view, pos, files, e);
        return true;
      },
    }),
  ];
}
