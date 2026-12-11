import type { EditorController, EditorOptions } from "@raasta/core";
import { locale, onLocaleChange, t } from "../i18n";
import { onThemeChange, theme } from "./theme";
import { demoComponents } from "./components";
import { h } from "./dom";

type EditorModule = typeof import("@raasta/editor");

let modPromise: Promise<EditorModule> | null = null;
const live = new Set<EditorController>();

/** One shared chunk for every editor on the page, fetched on first need. */
export function loadEditorModule(): Promise<EditorModule> {
  modPromise ??= import("@raasta/editor");
  return modPromise;
}

export function siteEditorDefaults(): EditorOptions {
  return {
    locale: locale(),
    dir: "rtl",
    theme: theme(),
    components: demoComponents,
  };
}

export interface MountOptions extends EditorOptions {
  /** Called after creation; return value ignored. */
  onReady?(editor: EditorController): void;
}

/**
 * Mounts a Raasta editor into `host`, replacing its skeleton. Failures leave a readable notice
 * instead of a broken section, since the editor packages may be mid-development.
 */
export async function mountEditor(host: HTMLElement, options: MountOptions = {}): Promise<EditorController | null> {
  host.dataset.state = "loading";
  try {
    const mod = await loadEditorModule();
    const { onReady, ...opts } = options;
    host.replaceChildren();
    const editor = mod.createEditor(host, { ...siteEditorDefaults(), ...opts });
    live.add(editor);
    editor.on("destroy", () => live.delete(editor));
    host.dataset.state = "ready";
    onReady?.(editor);
    return editor;
  } catch (error) {
    console.warn("[site] editor unavailable", error);
    host.dataset.state = "failed";
    host.replaceChildren(h("p", { class: "editor-failed", role: "status", text: t("ui.loadFailed") }));
    return null;
  }
}

onThemeChange((next) => {
  for (const ed of live) ed.updateOptions({ theme: next });
});
onLocaleChange((next) => {
  for (const ed of live) ed.updateOptions({ locale: next });
});

/** Re-exported lazily for sections that need renderer helpers alongside the editor. */
export async function loadRenderer(): Promise<typeof import("@raasta/renderer")> {
  return import("@raasta/renderer");
}
