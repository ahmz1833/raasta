import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { normalizePastedText, type AssetRef, type FeatureFlags, type MdxPipeline } from "@raasta/core";
import { imageMarkdown } from "./commands.js";
import { enclosing, inVerbatimContext, treeUpTo } from "./syntax.js";

export interface PasteEnv {
  features: FeatureFlags;
  pipeline: MdxPipeline;
  canUpload: boolean;
  uploadFiles(files: File[]): Promise<AssetRef[]>;
  t(key: string, params?: Record<string, string | number>): string;
  /** False once the engine is destroyed (uploads may resolve later). */
  alive(): boolean;
}

/** Give the Markdown parser the document's reference labels without reparsing the whole document. */
function referenceDefinitions(state: EditorState): string {
  const definitions: string[] = [];
  treeUpTo(state, state.doc.length).iterate({
    enter(node) {
      if (node.name !== "LinkReference") return;
      if (state.selection.ranges.some((range) => range.from < node.to && range.to > node.from)) return;
      const label = node.node.getChild("LinkLabel");
      if (label) definitions.push(`${state.sliceDoc(label.from, label.to)}: <>`);
    },
  });
  return definitions.length ? "\n\n" + definitions.join("\n") : "";
}

/** Normalized text for a paste at `pos`, or null when it must be inserted verbatim. */
export function normalizePaste(state: EditorState, pos: number, text: string, env: Pick<PasteEnv, "features" | "pipeline">): string | null {
  if (!env.features.normalizePersianOnPaste) return null;
  const line = state.doc.lineAt(pos);
  const tree = treeUpTo(state, line.to);
  if (inVerbatimContext(state, pos, tree) || enclosing(tree, pos, pos, "URL")) return null;
  // Empty link destinations and URL fragments may have no syntax node yet.
  const before = line.text.slice(0, pos - line.from);
  if (/\]\(\s*<?[^\s)<>]*$|\b(?:(?:https?|ftps?):\/\/|www\.|mailto:)[^\s<>()[\]"'«»،؛]*$/i.test(before)) return null;
  const options = { digits: env.features.pasteDigits };
  const suffix = text.includes("[") && text.includes("]") ? referenceDefinitions(state) : "";
  let out = normalizePastedText(text + suffix, env.pipeline, options);
  if (suffix) {
    // A malformed fragment can make the parser treat the definitions as prose.
    out = out.endsWith(suffix) ? out.slice(0, -suffix.length) : normalizePastedText(text, env.pipeline, options);
  }
  return out === text ? null : out;
}

/* ------------------------------------------------------------------ */
/* Upload placeholders                                                  */
/* ------------------------------------------------------------------ */

interface Placeholder {
  id: string;
  /** Start of any leading space we inserted before this placeholder (equals `from` when none). */
  leadFrom: number;
  from: number;
  to: number;
  /** End of any `\n` separator we inserted after this placeholder in a multi-file batch. */
  trailTo: number;
  hasLead: boolean;
  hasTrail: boolean;
}

const addPlaceholder = StateEffect.define<Placeholder>();
const dropPlaceholder = StateEffect.define<string>();

/** Tracks placeholder ranges through edits so concurrent typing never misplaces the final image. */
export const placeholders = StateField.define<Placeholder[]>({
  create: () => [],
  update(value, tr) {
    let next = tr.docChanged
      ? value.map((p) => ({
          ...p,
          leadFrom: tr.changes.mapPos(p.leadFrom, 1),
          from: tr.changes.mapPos(p.from, 1),
          to: tr.changes.mapPos(p.to, -1),
          trailTo: tr.changes.mapPos(p.trailTo, -1),
        }))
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
  const replaced = replaceTo > pos ? view.state.sliceDoc(pos, replaceTo) : "";
  const lead = pos > line.from && view.state.sliceDoc(pos - 1, pos) !== " " ? " " : "";
  let offset = pos + lead.length;
  const effects = items.map((it, i) => {
    const hasLead = i === 0 && lead.length > 0;
    const hasTrail = i < items.length - 1;
    const from = offset;
    const to = from + it.text.length;
    const p: Placeholder = {
      id: it.id,
      leadFrom: hasLead ? pos : from,
      from,
      to,
      trailTo: hasTrail ? to + 1 : to,
      hasLead,
      hasTrail,
    };
    offset = to + (hasTrail ? 1 : 0);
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

  const settleAll = (replacements: Array<string | null>) => {
    if (!env.alive()) return;
    const tracked = view.state.field(placeholders, false) ?? [];
    const entries = items.map((it, i) => ({
      item: it,
      ph: tracked.find((p) => p.id === it.id),
      replacement: replacements[i] ?? null,
    }));
    const anySucceeded = entries.some((e) => e.replacement !== null);
    let lastSucceeded = -1;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i]!.replacement !== null) {
        lastSucceeded = i;
        break;
      }
    }
    const changes: Array<{ from: number; to: number; insert: string }> = [];
    const dropEffects = items.map((it) => dropPlaceholder.of(it.id));

    for (let i = 0; i < entries.length; i++) {
      const { item, ph, replacement } = entries[i]!;
      if (!ph) continue;
      if (view.state.sliceDoc(ph.from, ph.to) !== item.text) continue;

      if (replacement !== null) {
        changes.push({ from: ph.from, to: ph.to, insert: replacement });
        continue;
      }

      let from = ph.from;
      let to = ph.to;
      // Only remove the leading space we inserted when every file in this batch failed.
      if (!anySucceeded && ph.hasLead && ph.from - ph.leadFrom === 1 && view.state.sliceDoc(ph.leadFrom, ph.from) === " ") {
        from = ph.leadFrom;
      }
      // If this is the first failed item after the last succeeded one, remove the `\n` we inserted before it.
      if (anySucceeded && i === lastSucceeded + 1) {
        const prev = entries[lastSucceeded]!.ph;
        if (
          prev &&
          prev.hasTrail &&
          prev.trailTo - prev.to === 1 &&
          prev.trailTo === ph.from &&
          view.state.sliceDoc(prev.to, prev.trailTo) === "\n"
        ) {
          from = prev.to;
        }
      }
      // Only remove a `\n` separator that we inserted between batch items, never a pre-existing newline.
      if (ph.hasTrail && ph.trailTo - ph.to === 1 && view.state.sliceDoc(ph.to, ph.trailTo) === "\n") {
        to = ph.trailTo;
      }
      const restore = !anySucceeded && i === 0 ? replaced : "";
      changes.push({ from, to, insert: restore });
    }

    view.dispatch({ changes: changes.length ? changes : undefined, effects: dropEffects, userEvent: "input.paste" });
  };

  env.uploadFiles(files).then(
    (refs) => {
      const replacements = items.map((it, i) => {
        const ref = refs[i];
        if (!ref) return null;
        const alt = ref.alt ?? ref.name ?? it.file.name.replace(/\.[^.]+$/, "");
        return isImage(it.file, ref)
          ? imageMarkdown({ src: ref.url, alt, title: ref.title })
          : `[${(ref.name ?? it.file.name).replace(/[[\]]/g, "\\$&")}](${ref.url})`;
      });
      settleAll(replacements);
    },
    () => settleAll(items.map(() => null)),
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
