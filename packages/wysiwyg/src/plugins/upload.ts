import type { AssetRef } from "@raasta/core";
import type { Node as PMNode } from "prosemirror-model";
import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";

interface Pending {
  id: string;
  pos: number;
  file: File;
}

type UploadMeta = { add?: Pending[]; remove?: string[] };

export const uploadPluginKey = new PluginKey<DecorationSet>("rst-upload");

let seq = 0;

function placeholderDom(item: Pending, pctx: WysiwygPluginContext, registry: Map<string, HTMLElement>): HTMLElement {
  const el = document.createElement("span");
  el.className = "rst-image rst-upload";
  el.dataset.state = "uploading";
  el.dataset.uploadId = item.id;
  el.contentEditable = "false";
  if (item.file.type.startsWith("image/") && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const img = document.createElement("img");
    const url = URL.createObjectURL(item.file);
    img.src = url;
    img.alt = "";
    img.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
    el.append(img);
  }
  const bar = document.createElement("span");
  bar.className = "rst-upload-progress";
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  const label = document.createElement("span");
  label.className = "rst-upload-label";
  label.textContent = pctx.engine.t("image.uploading", { percent: 0 });
  el.append(bar, label);
  registry.set(item.id, el);
  return el;
}

function fileBaseName(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

function nodeFor(ref: AssetRef, file: File, state: EditorState): PMNode {
  const { schema } = state;
  const isImage = (ref.mime ?? file.type).startsWith("image/");
  if (isImage) {
    return schema.nodes.image!.create({ src: ref.url, alt: ref.alt ?? fileBaseName(file.name), title: ref.title ?? null });
  }
  return schema.text(ref.name ?? file.name, [schema.marks.link!.create({ href: ref.url, title: ref.title ?? null })]);
}

function filesFrom(list: FileList | null | undefined): File[] {
  return list ? Array.from(list) : [];
}

function accepts(file: File, accept: string | undefined): boolean {
  const patterns = (accept ?? "image/*").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return patterns.some((p) => (p.endsWith("/*") ? type.startsWith(p.slice(0, -1)) : p.startsWith(".") ? name.endsWith(p) : type === p));
}

export interface UploadController {
  /** Upload files through the controller and insert them at `pos` (default: selection). */
  insertFiles(view: EditorView, files: File[], pos?: number): Promise<void>;
}

/**
 * Pasted / dropped files go to `ctx.uploadFiles`; a widget placeholder (with a
 * local preview and progress from the controller's upload events) marks the
 * insertion point and is replaced by image/link nodes on success.
 */
export function uploadPlugin(pctx: WysiwygPluginContext): Plugin & UploadController {
  const widgets = new Map<string, HTMLElement>();
  const byFile = new Map<File, string>();
  const controllerIds = new Map<string, string>();
  let unsubscribe: Array<() => void> = [];

  const canUpload = (view: EditorView) => {
    const o = pctx.getOptions();
    return view.editable && !o.readOnly && o.features.images !== false && !!o.assets?.upload;
  };

  async function insertFiles(view: EditorView, files: File[], pos?: number) {
    const o = pctx.getOptions();
    const accepted = files.filter((f) => accepts(f, o.assets?.accept));
    if (!accepted.length) return;
    let at = pos ?? view.state.selection.from;
    if (pos == null && !view.state.selection.empty) {
      view.dispatch(view.state.tr.deleteSelection());
      at = view.state.selection.from;
    }
    const items: Pending[] = accepted.map((file) => ({ id: `rst-upload-${++seq}`, pos: at, file }));
    for (const item of items) byFile.set(item.file, item.id);
    view.dispatch(view.state.tr.setMeta(uploadPluginKey, { add: items } satisfies UploadMeta));

    const finish = (refs: AssetRef[] | null) => {
      for (const item of items) byFile.delete(item.file);
      if ((view as EditorView & { isDestroyed?: boolean }).isDestroyed) return;
      const set = uploadPluginKey.getState(view.state) ?? DecorationSet.empty;
      const tr = view.state.tr;
      items.forEach((item, i) => {
        const ref = refs?.[i];
        const found = set.find(undefined, undefined, (spec) => spec.id === item.id)[0];
        if (!ref || !found) return;
        const at = tr.mapping.map(found.from);
        try {
          tr.insert(at, nodeFor(ref, item.file, view.state));
        } catch {
          /* position no longer accepts inline content */
        }
      });
      tr.setMeta(uploadPluginKey, { remove: items.map((i) => i.id) } satisfies UploadMeta);
      view.dispatch(tr);
      for (const item of items) widgets.delete(item.id);
    };

    try {
      finish(await pctx.engine.uploadFiles(accepted));
    } catch {
      finish(null);
    }
  }

  const plugin = new Plugin<DecorationSet>({
    key: uploadPluginKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) {
        set = set.map(tr.mapping, tr.doc);
        const meta = tr.getMeta(uploadPluginKey) as UploadMeta | undefined;
        if (meta?.add) {
          set = set.add(
            tr.doc,
            meta.add.map((item) =>
              Decoration.widget(Math.min(item.pos, tr.doc.content.size), () => placeholderDom(item, pctx, widgets), { id: item.id, side: -1 }),
            ),
          );
        }
        if (meta?.remove) set = set.remove(set.find(undefined, undefined, (spec) => meta.remove!.includes(spec.id)));
        return set;
      },
    },
    view() {
      // Map controller upload ids to placeholders by File identity to show progress.
      const editor = pctx.engine.editor as unknown as { on?: (e: string, h: (p: never) => void) => () => void } | undefined;
      if (editor?.on) {
        unsubscribe = [
          editor.on("uploadStart", ((p: { id: string; file: File }) => {
            const own = byFile.get(p.file);
            if (own) controllerIds.set(p.id, own);
          }) as never),
          editor.on("uploadProgress", ((p: { id: string; fraction: number }) => {
            const el = widgets.get(controllerIds.get(p.id) ?? "");
            if (!el) return;
            const percent = Math.round(Math.max(0, Math.min(1, p.fraction)) * 100);
            el.style.setProperty("--rst-progress", `${percent}%`);
            el.querySelector(".rst-upload-progress")?.setAttribute("aria-valuenow", String(percent));
            const label = el.querySelector(".rst-upload-label");
            if (label) label.textContent = pctx.engine.t("image.uploading", { percent });
          }) as never),
          editor.on("uploadEnd", ((p: { id: string }) => controllerIds.delete(p.id)) as never),
        ];
      }
      return {
        destroy() {
          for (const off of unsubscribe) off();
          unsubscribe = [];
        },
      };
    },
    props: {
      decorations(state) {
        return uploadPluginKey.getState(state);
      },
      handlePaste(view, event) {
        const files = filesFrom(event.clipboardData?.files);
        if (!files.length || !canUpload(view) || view.state.selection.$from.parent.type.spec.code) return false;
        void insertFiles(view, files);
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (moved) return false;
        const files = filesFrom((event as DragEvent).dataTransfer?.files);
        if (!files.length || !canUpload(view)) return false;
        const e = event as DragEvent;
        const pos = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos;
        event.preventDefault();
        void insertFiles(view, files, pos ?? view.state.selection.from);
        return true;
      },
    },
  });
  return Object.assign(plugin, { insertFiles });
}
