import type { Diagnostic, EditorMode, ResolvedEditorOptions, SelectionInfo } from "@raasta/core";
import { h, icon } from "./dom.js";
import { ICONS } from "./icons.js";

export interface StatusHost {
  doc: Document;
  t(key: string, params?: Record<string, string | number>): string;
  options(): ResolvedEditorOptions;
  onDiagnosticsClick(): void;
}

export interface StatusState {
  words: number;
  chars: number;
  selection: SelectionInfo | null;
  mode: EditorMode;
  diagnostics: Diagnostic[];
  dirty: boolean;
}

export class StatusBar {
  readonly el: HTMLElement;
  private parts: Partial<Record<"words" | "chars" | "mode" | "dir" | "zwnj" | "diagnostics", HTMLElement>> = {};
  private fmt: Intl.NumberFormat;
  /** Extra slot where the shell can park the mode switcher when there is no toolbar. */
  readonly endSlot: HTMLElement;

  constructor(private host: StatusHost) {
    const { doc, t } = host;
    const o = host.options();
    const cfg = o.chrome.statusBar;
    this.fmt = new Intl.NumberFormat(o.locale === "fa" ? "fa-IR" : o.locale);
    this.el = h(doc, "div", { class: "rst-statusbar", role: "status", "aria-live": "off" });
    const start = h(doc, "div", { class: "rst-status-group rst-status-start" });
    const end = h(doc, "div", { class: "rst-status-group rst-status-end" });
    this.endSlot = end;
    this.el.append(start, end);
    if (!cfg) return;
    if (cfg.wordCount) {
      this.parts.words = h(doc, "span", { class: "rst-status-item", "data-status": "words" });
      this.parts.chars = h(doc, "span", { class: "rst-status-item", "data-status": "chars" });
      start.append(this.parts.words, this.parts.chars);
    }
    if (cfg.diagnostics) {
      const b = h(doc, "button", { type: "button", class: "rst-status-item rst-status-btn", "data-status": "diagnostics", "data-count": "0" });
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => host.onDiagnosticsClick());
      this.parts.diagnostics = b;
      start.append(b);
    }
    if (cfg.zwnjIndicator) {
      this.parts.zwnj = h(doc, "span", { class: "rst-status-item rst-status-zwnj", "data-status": "zwnj", "data-active": "false", title: t("cmd.insertZwnj") }, t("status.zwnj"));
      end.append(this.parts.zwnj);
    }
    if (cfg.dir) {
      this.parts.dir = h(doc, "span", { class: "rst-status-item", "data-status": "dir" });
      end.append(this.parts.dir);
    }
    if (cfg.mode) {
      this.parts.mode = h(doc, "span", { class: "rst-status-item", "data-status": "mode" });
      end.append(this.parts.mode);
    }
  }

  private n(v: number): string {
    return this.fmt.format(v);
  }

  update(s: StatusState) {
    const { t } = this.host;
    const p = this.parts;
    setText(p.words, t("status.words", { count: this.n(s.words) }));
    if (p.chars) {
      const sel = s.selection?.selectedChars ?? 0;
      setText(p.chars, sel > 0 ? t("status.selected", { count: this.n(sel) }) : t("status.chars", { count: this.n(s.chars) }));
    }
    setText(p.mode, t(`mode.${s.mode}`));
    if (p.dir) {
      const d = s.selection?.dir ?? this.host.options().dir;
      setText(p.dir, t(`shell.dir.${d}`));
      p.dir.dataset.dir = d;
      p.dir.title = t(`dir.${d}`);
    }
    if (p.zwnj) p.zwnj.dataset.active = String(!!s.selection?.nearZwnj);
    if (p.diagnostics) {
      const errors = s.diagnostics.filter((d) => d.severity === "error").length;
      const warnings = s.diagnostics.length - errors;
      const b = p.diagnostics as HTMLButtonElement;
      const key = `${errors}/${warnings}`;
      if (b.dataset.key !== key) {
        b.dataset.key = key;
        b.dataset.count = String(s.diagnostics.length);
        b.dataset.severity = errors ? "error" : warnings ? "warning" : "none";
        b.replaceChildren(
          icon(this.host.doc, errors || warnings ? ICONS.warning : ICONS.check) ?? "",
          h(this.host.doc, "span", {}, errors || !warnings ? t("status.errors", { count: this.n(errors) }) : t("status.warnings", { count: this.n(warnings) })),
        );
        b.disabled = s.diagnostics.length === 0;
      }
    }
    this.el.dataset.dirty = String(s.dirty);
  }

  destroy() {
    this.el.remove();
  }
}

function setText(el: HTMLElement | undefined, text: string) {
  if (el && el.textContent !== text) el.textContent = text;
}
