/** `<raasta-editor>` custom element (form-associated, light DOM). Importing this module defines it. */
import type { EditorController, EditorMode, EditorOptions, EditorPresetName, Locale, TextDirection, ThemeName } from "@raasta/core";
import { createEditor } from "./controller.js";

const ATTRS = ["preset", "mode", "locale", "content-language", "dir", "theme", "placeholder", "readonly", "disabled", "name", "value", "format", "style-nonce"] as const;

export interface RaastaEditorElement extends HTMLElement {
  value: string;
  options: EditorOptions;
  readonly editor: EditorController | null;
  readonly form: HTMLFormElement | null;
}

function makeClass(): CustomElementConstructor {
  return class RaastaEditor extends HTMLElement implements RaastaEditorElement {
    static formAssociated = true;
    static observedAttributes = [...ATTRS];

    #internals: ElementInternals | null = null;
    #options: EditorOptions = {};
    #pending: string | null = null;
    #editor: EditorController | null = null;
    #offs: Array<() => void> = [];
    #focusValue = "";
    #disabled = false;
    #defaultValue: string | null = null;

    constructor() {
      super();
      try {
        this.#internals = this.attachInternals();
      } catch {
        this.#internals = null;
      }
    }

    get editor() {
      return this.#editor;
    }

    get form(): HTMLFormElement | null {
      return this.#internals?.form ?? null;
    }

    get value(): string {
      return this.#editor ? this.#editor.getValue() : (this.#pending ?? this.getAttribute("value") ?? "");
    }

    set value(v: string) {
      const next = v == null ? "" : String(v);
      if (this.#editor) this.#editor.setValue(next);
      else this.#pending = next;
      this.#syncForm();
    }

    get options(): EditorOptions {
      return this.#options;
    }

    set options(o: EditorOptions) {
      this.#options = { ...o };
      if (this.#editor) this.#editor.updateOptions(this.#attrOptions(this.#options));
    }

    #attrOptions(base: EditorOptions): EditorOptions {
      const out: EditorOptions = { ...base };
      const a = (n: string) => this.getAttribute(n);
      if (a("preset")) out.preset = a("preset") as EditorPresetName;
      if (a("mode")) out.mode = a("mode") as EditorMode;
      out.contentLanguage = a("content-language") || base.contentLanguage;
      if (a("locale")) out.locale = a("locale") as Locale;
      if (a("dir") === "rtl" || a("dir") === "ltr") out.dir = a("dir") as TextDirection;
      if (a("theme")) out.theme = a("theme") as ThemeName;
      if (a("placeholder") != null) out.placeholder = a("placeholder")!;
      if (a("name")) out.name = a("name")!;
      if (a("format") === "md" || a("format") === "mdx") out.format = a("format") as "md" | "mdx";
      if (a("style-nonce")) out.styleNonce = a("style-nonce")!;
      if (this.hasAttribute("readonly") || this.#disabled || this.hasAttribute("disabled")) out.readOnly = true;
      else if (base.readOnly === undefined) out.readOnly = false;
      return out;
    }

    connectedCallback() {
      if (!this.style.display) this.style.display = "block";
      if (this.#editor) return;
      const initial = this.#pending ?? this.#options.value ?? this.getAttribute("value") ?? this.#takeInlineSource() ?? "";
      this.#pending = null;
      this.#defaultValue ??= initial;
      const opts = this.#attrOptions({ ...this.#options, value: initial });
      const editor = createEditor(this, opts);
      this.#editor = editor;
      this.#offs.push(
        editor.on("change", (detail) => {
          this.#syncForm();
          this.dispatchEvent(new CustomEvent("raasta-change", { detail, bubbles: true, composed: true }));
          this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        }),
        editor.on("modeChange", (detail) => this.dispatchEvent(new CustomEvent("raasta-mode-change", { detail, bubbles: true, composed: true }))),
        editor.on("focus", () => (this.#focusValue = editor.getValue())),
        editor.on("blur", () => {
          if (editor.getValue() !== this.#focusValue) this.dispatchEvent(new Event("change", { bubbles: true }));
        }),
      );
      this.#syncForm();
    }

    /** `<raasta-editor><textarea>…</textarea></raasta-editor>` works as a no-JS fallback and initial value. */
    #takeInlineSource(): string | null {
      const ta = this.querySelector(":scope > textarea, :scope > template");
      if (!ta) return null;
      const text = ta instanceof HTMLTemplateElement ? (ta.content.textContent ?? "") : (ta as HTMLTextAreaElement).value;
      ta.remove();
      return text;
    }

    disconnectedCallback() {
      // Moving the element re-connects it in the same task; only tear down real removals.
      queueMicrotask(() => {
        if (this.isConnected || !this.#editor) return;
        this.#pending = this.#editor.getValue();
        for (const off of this.#offs) off();
        this.#offs = [];
        this.#editor.destroy();
        this.#editor = null;
      });
    }

    attributeChangedCallback(name: string, old: string | null, next: string | null) {
      if (old === next || !this.#editor) return;
      if (name === "value") {
        this.#defaultValue = next ?? "";
        if (!this.#editor.isDirty()) this.#editor.setValue(next ?? "", { markClean: true });
        this.#syncForm();
        return;
      }
      if (name === "mode" && next) {
        this.#editor.setMode(next as EditorMode);
        return;
      }
      const opts = this.#attrOptions(this.#options);
      delete opts.value;
      delete opts.mode;
      this.#editor.updateOptions(opts);
    }

    #syncForm() {
      try {
        this.#internals?.setFormValue(this.value);
      } catch {
        /* not form-associated in this environment */
      }
    }

    formResetCallback() {
      const v = this.#defaultValue ?? "";
      if (this.#editor) this.#editor.setValue(v, { markClean: true });
      else this.#pending = v;
      this.#syncForm();
    }

    formDisabledCallback(disabled: boolean) {
      this.#disabled = disabled;
      this.#editor?.updateOptions({ readOnly: disabled || this.hasAttribute("readonly") });
    }

    formStateRestoreCallback(state: string | File | FormData | null) {
      if (typeof state === "string") this.value = state;
    }

    override focus() {
      this.#editor?.focus();
    }
  };
}

/** Registers the element (idempotent). */
export function defineRaastaElement(tagName = "raasta-editor"): void {
  if (typeof customElements === "undefined" || typeof HTMLElement === "undefined") return;
  if (customElements.get(tagName)) return;
  customElements.define(tagName, makeClass());
}

defineRaastaElement();
