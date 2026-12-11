import { isSafeUrl, localize, URL_ATTRIBUTES, type Locale, type MdxComponentSpec, type PropSpec, type PropValue } from "@raasta/core";
import { button, h } from "./dom.js";

export interface PropsFormOptions {
  spec: MdxComponentSpec | undefined;
  props: Record<string, PropValue>;
  /** Inline Markdown children (inline components); `undefined` hides the field. */
  children?: string;
  t(key: string, params?: Record<string, string | number>): string;
  locale: Locale;
  readOnly?: boolean;
  onApply(props: Record<string, PropValue>, children?: string): void;
  onCancel(): void;
  onRemove?(): void;
}

interface Field {
  name: string;
  spec: PropSpec;
  read(): { ok: true; value: PropValue | undefined } | { ok: false };
  el: HTMLElement;
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
}

function inferSpec(value: PropValue): PropSpec {
  if (typeof value === "boolean") return { type: "boolean" };
  if (typeof value === "number") return { type: "number" };
  if (typeof value === "string") return { type: "string" };
  return { type: "json" };
}

let formSeq = 0;

function buildField(name: string, spec: PropSpec, value: PropValue | undefined, o: PropsFormOptions): Field {
  const id = `rst-prop-${++formSeq}`;
  const labelText = localize(spec.label, o.locale) || name;
  const label = h("label", { for: id, class: "rst-prop-label" }, labelText, spec.required ? h("span", { class: "rst-prop-required", "aria-hidden": "true" }, "*") : null);
  const description = localize(spec.description, o.locale);
  const common = { id, name, required: !!spec.required, disabled: !!o.readOnly, "aria-describedby": description ? `${id}-desc` : null };
  let input: Field["input"];
  let read: Field["read"];
  const current = value ?? spec.default;

  switch (spec.type) {
    case "boolean": {
      const box = h("input", { ...common, type: "checkbox", required: false });
      box.checked = current === true;
      input = box;
      read = () => ({ ok: true, value: box.checked ? true : value === undefined ? undefined : false });
      break;
    }
    case "number": {
      const num = h("input", { ...common, type: "number", step: "any", dir: "ltr", value: typeof current === "number" ? current : "" });
      input = num;
      read = () => {
        if (num.value.trim() === "") return spec.required ? { ok: false } : { ok: true, value: undefined };
        const n = Number(num.value);
        return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
      };
      break;
    }
    case "enum": {
      const options = spec.options ?? [];
      const sel = h(
        "select",
        common,
        spec.required ? null : h("option", { value: "" }, "—"),
        ...options.map((opt) => h("option", { value: opt }, opt)),
      );
      if (typeof current === "string" && !options.includes(current)) sel.append(h("option", { value: current }, current));
      sel.value = typeof current === "string" ? current : "";
      input = sel;
      read = () => (sel.value === "" ? (spec.required ? { ok: false } : { ok: true, value: undefined }) : { ok: true, value: sel.value });
      break;
    }
    case "json": {
      const area = h("textarea", { ...common, dir: "ltr", rows: 4, spellcheck: "false", class: "rst-prop-json" });
      area.value = current === undefined ? "" : JSON.stringify(current, null, 2);
      input = area;
      read = () => {
        if (area.value.trim() === "") return spec.required ? { ok: false } : { ok: true, value: undefined };
        try {
          return { ok: true, value: JSON.parse(area.value) as PropValue };
        } catch {
          return { ok: false };
        }
      };
      break;
    }
    default: {
      const lower = name.toLowerCase();
      const isUrl = spec.type === "url" || URL_ATTRIBUTES.has(lower);
      const urlCtx = ["src", "srcset", "poster", "background"].includes(lower) ? "image" : "link";
      const dir = isUrl ? "ltr" : spec.dir ?? "auto";
      const text =
        spec.multiline && !isUrl
          ? h("textarea", { ...common, dir, rows: 3 })
          : h("input", { ...common, dir, type: isUrl ? "url" : "text", spellcheck: isUrl ? "false" : null });
      text.value = typeof current === "string" ? current : current == null ? "" : String(current);
      input = text;
      read = () => {
        if (text.value === "") return spec.required ? { ok: false } : { ok: true, value: value === "" ? "" : undefined };
        if (isUrl && !isSafeUrl(text.value, urlCtx)) return { ok: false };
        return { ok: true, value: text.value };
      };
    }
  }

  const el = h(
    "div",
    { class: "rst-prop-field", "data-prop": name, "data-type": spec.type },
    spec.type === "boolean" ? h("span", { class: "rst-prop-check" }, input, label) : label,
    spec.type === "boolean" ? null : input,
    description ? h("small", { id: `${id}-desc`, class: "rst-prop-description" }, description) : null,
  );
  return { name, spec, read, el, input };
}

/** Form generated from a component's `PropSpec`s (plus any extra props present on the node). */
export function buildPropsForm(o: PropsFormOptions): HTMLFormElement {
  const fields: Field[] = [];
  const specs = o.spec?.props ?? {};
  for (const [name, spec] of Object.entries(specs)) fields.push(buildField(name, spec, o.props[name], o));
  for (const [name, value] of Object.entries(o.props)) {
    if (!(name in specs)) fields.push(buildField(name, inferSpec(value), value, o));
  }

  let childrenField: HTMLTextAreaElement | null = null;
  if (o.children !== undefined) {
    childrenField = h("textarea", { class: "rst-prop-children", rows: 2, dir: "auto", disabled: !!o.readOnly, "aria-label": o.t("component.edit") });
    childrenField.value = o.children;
  }

  const apply = h("button", { type: "submit", class: "rst-button rst-button-primary", disabled: !!o.readOnly }, o.t("link.apply"));
  const cancel = button(o.t("cancel"), { class: "rst-button" });
  cancel.addEventListener("click", () => o.onCancel());
  const remove = o.onRemove && !o.readOnly ? button(o.t("component.remove"), { class: "rst-button rst-button-danger", "data-action": "remove" }) : null;
  remove?.addEventListener("click", () => o.onRemove?.());

  const form = h(
    "form",
    { class: "rst-props-form", novalidate: true },
    h("div", { class: "rst-props-title" }, localize(o.spec?.label, o.locale) || o.spec?.name || o.t("component.props")),
    ...fields.map((f) => f.el),
    childrenField,
    h("div", { class: "rst-props-actions" }, apply, cancel, remove),
  );

  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      o.onCancel();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (o.readOnly) return;
    const props: Record<string, PropValue> = {};
    let valid = true;
    for (const f of fields) {
      const r = f.read();
      f.input.toggleAttribute("aria-invalid", !r.ok);
      if (!r.ok) {
        if (valid) f.input.focus();
        valid = false;
        continue;
      }
      if (r.value !== undefined) props[f.name] = r.value;
    }
    if (valid) o.onApply(props, childrenField ? childrenField.value : undefined);
  });
  return form;
}

/** First focusable control of a form. */
export function firstField(form: HTMLFormElement): HTMLElement | null {
  return form.querySelector<HTMLElement>("input, select, textarea, button");
}
