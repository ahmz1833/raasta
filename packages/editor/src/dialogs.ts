import {
  COMMAND_KEYS,
  HEADING_KEY_PREFIX,
  MODE_KEYS,
  localize,
  type AssetRef,
  type ComponentRegistry,
  type Diagnostic,
  type Locale,
  type MdxComponentSpec,
  type PropValue,
} from "@raasta/core";
import { formatShortcut, h, icon } from "./dom.js";
import { ICONS } from "./icons.js";

type T = (key: string, params?: Record<string, string | number>) => string;

export interface DialogHandle {
  el: HTMLElement;
  close(): void;
}

let dialogSeq = 0;

export function openDialog(
  layer: HTMLElement,
  kind: string,
  title: string,
  body: Node[],
  opts: { t: T; onClose?: () => void; className?: string },
): DialogHandle {
  const doc = layer.ownerDocument;
  const titleId = `rst-dialog-title-${++dialogSeq}`;
  const closeBtn = h(doc, "button", { type: "button", class: "rst-icon-btn rst-dialog-close", "aria-label": opts.t("close"), title: opts.t("close") }, icon(doc, ICONS.close));
  const el = h(
    doc,
    "div",
    { class: `rst-dialog ${opts.className ?? ""}`.trim(), role: "dialog", "aria-modal": "false", "aria-labelledby": titleId, "data-dialog": kind, tabindex: -1 },
    h(doc, "div", { class: "rst-dialog-header" },
      h(doc, "span", { class: "rst-dialog-symbol" }, icon(doc, ICONS[kind])),
      h(doc, "h2", { class: "rst-dialog-title", id: titleId }, title),
      closeBtn,
    ),
    h(doc, "div", { class: "rst-dialog-body" }, ...body),
  );
  const previous = (layer.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    el.remove();
    opts.onClose?.();
    if (previous && previous.isConnected && layer.parentElement?.contains(previous)) previous.focus();
  }
  closeBtn.addEventListener("click", close);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  layer.append(el);
  const first = el.querySelector<HTMLElement>("input, select, textarea, .rst-dialog-body button") ?? el;
  first.focus();
  return { el, close };
}

/* ------------------------------------------------------------------ */

export interface ImageDialogDeps {
  t: T;
  canUpload: boolean;
  canPick: boolean;
  accept: string;
  insert(ref: { src: string; alt?: string; title?: string }): boolean | void;
  upload(files: File[]): Promise<AssetRef[]>;
  pick(): Promise<AssetRef[] | null>;
}

export function imageDialog(layer: HTMLElement, d: ImageDialogDeps, onClose?: () => void): DialogHandle {
  const doc = layer.ownerDocument;
  const { t } = d;
  const src = h(doc, "input", { type: "text", inputmode: "url", name: "src", class: "rst-input", dir: "ltr", placeholder: "https://", autocomplete: "off" });
  const alt = h(doc, "input", { type: "text", name: "alt", class: "rst-input", dir: "auto" });
  const status = h(doc, "div", { class: "rst-dialog-status", "aria-live": "polite" });
  const file = h(doc, "input", { type: "file", accept: d.accept, hidden: true, "data-action": "file" });
  const sources = h(doc, "div", { class: "rst-image-sources" });
  const actions = h(doc, "div", { class: "rst-dialog-actions" });
  const form = h(
    doc,
    "form",
    { class: "rst-form" },
    h(doc, "label", { class: "rst-field" }, h(doc, "span", {}, t("image.src")), src),
    h(doc, "label", { class: "rst-field" }, h(doc, "span", {}, t("image.alt")), alt),
    sources,
    status,
    actions,
  );
  let dialog: DialogHandle;
  const setBusy = (busy: boolean) => {
    form.setAttribute("aria-busy", String(busy));
    for (const button of form.querySelectorAll<HTMLButtonElement>('button:not([data-action="cancel"])')) {
      button.disabled = busy;
    }
  };
  const done = (ref: AssetRef) => {
    if (!dialog.el.isConnected) return;
    src.value = ref.url;
    if (ref.alt && !alt.value) alt.value = ref.alt;
    dialog.close();
    d.insert({ src: ref.url, alt: ref.alt || alt.value || undefined, title: ref.title });
  };
  if (d.canUpload) {
    const up = h(doc, "button", { type: "button", class: "rst-btn", "data-action": "upload" }, icon(doc, ICONS.upload), t("image.upload"));
    up.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const files = [...(file.files ?? [])];
      if (!files.length || form.ariaBusy === "true") return;
      file.value = "";
      status.textContent = t("image.uploading", { percent: 0 });
      setBusy(true);
      try {
        const refs = await d.upload(files);
        if (refs[0]) done(refs[0]);
        else status.textContent = t("image.uploadFailed");
      } catch {
        status.textContent = t("image.uploadFailed");
      } finally {
        setBusy(false);
      }
    });
    sources.append(up, file);
  }
  if (d.canPick) {
    const lib = h(doc, "button", { type: "button", class: "rst-btn", "data-action": "library" }, icon(doc, ICONS.library), t("image.pick"));
    lib.addEventListener("click", async () => {
      if (form.ariaBusy === "true") return;
      setBusy(true);
      try {
        const refs = await d.pick();
        if (refs?.[0]) done(refs[0]);
      } catch {
        status.textContent = t("image.uploadFailed");
      } finally {
        setBusy(false);
        if (dialog.el.isConnected) lib.focus();
      }
    });
    sources.append(lib);
  }
  const cancel = h(doc, "button", { type: "button", class: "rst-btn", "data-action": "cancel" }, t("cancel"));
  cancel.addEventListener("click", () => dialog.close());
  actions.append(
    cancel,
    h(doc, "button", { type: "submit", class: "rst-btn rst-btn-primary", "data-action": "insert" }, icon(doc, ICONS.check), t("shell.insert")),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (form.ariaBusy === "true") return;
    const url = src.value.trim();
    if (!url) {
      src.focus();
      return;
    }
    dialog.close();
    d.insert({ src: url, alt: alt.value || undefined });
  });
  dialog = openDialog(layer, "image", t("cmd.image"), [form], { t, onClose });
  src.focus();
  return dialog;
}

/* ------------------------------------------------------------------ */

export function defaultProps(spec: MdxComponentSpec): Record<string, PropValue> {
  const out: Record<string, PropValue> = {};
  for (const [k, p] of Object.entries(spec.props ?? {})) if (p.default !== undefined) out[k] = p.default;
  return out;
}

export function componentDialog(
  layer: HTMLElement,
  registry: ComponentRegistry,
  locale: Locale,
  t: T,
  choose: (spec: MdxComponentSpec) => void,
  onClose?: () => void,
): DialogHandle {
  const doc = layer.ownerDocument;
  const specs = registry.list().filter((s) => !s.hidden);
  const list = h(doc, "div", { class: "rst-component-list" });
  let dialog: DialogHandle;
  for (const spec of specs) {
    const desc = localize(spec.description, locale);
    const b = h(
      doc,
      "button",
      { type: "button", class: "rst-component-option", "data-component": spec.name },
      h(doc, "span", { class: "rst-dialog-symbol" }, icon(doc, spec.icon ?? ICONS.component)),
      h(
        doc,
        "span",
        { class: "rst-component-option-text" },
        h(doc, "span", { class: "rst-component-option-label" }, localize(spec.label, locale) || spec.name),
        desc ? h(doc, "span", { class: "rst-component-option-desc" }, desc) : null,
      ),
      h(doc, "code", { class: "rst-component-option-tag", dir: "ltr" }, `<${spec.name}>`),
    );
    b.addEventListener("click", () => {
      dialog.close();
      choose(spec);
    });
    list.append(b);
  }
  list.addEventListener("keydown", (e) => {
    const buttons = [...list.querySelectorAll("button")];
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    const target = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (target == null) return;
    e.preventDefault();
    buttons[(target + buttons.length) % buttons.length]?.focus();
  });
  if (!specs.length) list.append(h(doc, "p", { class: "rst-empty" }, t("shell.noComponents")));
  dialog = openDialog(layer, "component", t("component.insert"), [list], { t, onClose });
  return dialog;
}

/* ------------------------------------------------------------------ */

export function helpDialog(layer: HTMLElement, t: T, onClose?: () => void, findKeys?: { find: string; replace: string }): DialogHandle {
  const doc = layer.ownerDocument;
  const rows: Array<[string, string[]]> = [];
  for (const [cmd, keys] of Object.entries(COMMAND_KEYS)) if (keys?.length) rows.push([t(`cmd.${cmd}`), keys]);
  for (let l = 1; l <= 6; l++) rows.push([t(`cmd.heading${l}`), [`${HEADING_KEY_PREFIX}${l}`]]);
  for (const [key, mode] of Object.entries(MODE_KEYS))
    rows.push([mode === "toggle-source" ? `${t("mode.wysiwyg")} ⇄ ${t("mode.source")}` : t(`mode.${mode}`), [key]]);
  if (findKeys) rows.push([t("find.find"), [findKeys.find]], [t("find.replace"), [findKeys.replace]]);
  rows.push([t("cmd.help"), ["Mod-Shift-/"]]);
  const table = h(
    doc,
    "table",
    { class: "rst-shortcuts" },
    h(
      doc,
      "tbody",
      {},
      rows.map(([label, keys]) =>
        h(
          doc,
          "tr",
          {},
          h(doc, "th", { scope: "row" }, label),
          h(doc, "td", {}, keys.map((k) => h(doc, "kbd", { dir: "ltr" }, formatShortcut(k)))),
        ),
      ),
    ),
  );
  return openDialog(layer, "help", t("shortcuts.title"), [table], { t, onClose, className: "rst-dialog-wide" });
}

/* ------------------------------------------------------------------ */

export interface NoticeOptions {
  kind: string;
  tone?: "error" | "warning" | "info";
  message: string;
  diagnostics?: Diagnostic[];
  onDiagnostic?(d: Diagnostic): void;
  actions?: Array<{ id: string; label: string; run(): void; primary?: boolean }>;
  /** ms; 0 keeps it until dismissed. */
  timeout?: number;
}

export class Notices {
  readonly el: HTMLElement;
  constructor(
    private doc: Document,
    private t: T,
  ) {
    this.el = h(doc, "div", { class: "rst-notices", "aria-live": "polite" });
  }

  show(o: NoticeOptions): HTMLElement {
    this.dismiss(o.kind);
    const { doc, t } = this;
    const el = h(doc, "div", { class: "rst-notice", "data-kind": o.kind, "data-tone": o.tone ?? "info", role: o.tone === "error" ? "alert" : "status" });
    const main = h(doc, "div", { class: "rst-notice-main" }, icon(doc, o.tone === "info" ? ICONS.help : ICONS.warning), h(doc, "p", { class: "rst-notice-msg" }, o.message));
    el.append(main);
    if (o.diagnostics?.length) {
      const list = h(doc, "ul", { class: "rst-notice-diags" });
      for (const d of o.diagnostics.slice(0, 8)) {
        const b = h(
          doc,
          "button",
          { type: "button", class: "rst-notice-diag", "data-line": d.line, "data-severity": d.severity },
          h(doc, "span", { class: "rst-notice-line" }, t("shell.line", { line: d.line })),
          h(doc, "span", { class: "rst-notice-diag-msg" }, d.message),
        );
        b.addEventListener("click", () => o.onDiagnostic?.(d));
        list.append(h(doc, "li", {}, b));
      }
      el.append(list);
    }
    const actions = h(doc, "div", { class: "rst-notice-actions" });
    for (const a of o.actions ?? []) {
      const b = h(doc, "button", { type: "button", class: a.primary ? "rst-btn rst-btn-primary" : "rst-btn", "data-action": a.id }, a.label);
      b.addEventListener("click", a.run);
      actions.append(b);
    }
    const close = h(doc, "button", { type: "button", class: "rst-icon-btn", "data-action": "dismiss", "aria-label": t("close"), title: t("close") }, icon(doc, ICONS.close));
    close.addEventListener("click", () => el.remove());
    actions.append(close);
    main.append(actions);
    this.el.append(el);
    if (o.timeout) setTimeout(() => el.remove(), o.timeout);
    return el;
  }

  get(kind: string): HTMLElement | null {
    return this.el.querySelector(`.rst-notice[data-kind="${CSS.escape(kind)}"]`);
  }

  dismiss(kind: string) {
    this.get(kind)?.remove();
  }

  clear() {
    this.el.replaceChildren();
  }
}
