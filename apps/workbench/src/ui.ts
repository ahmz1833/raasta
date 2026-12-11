/** Tiny DOM helpers for workbench chrome. Everything rendered here is `.wb-` scoped. */

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | number | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function section(title: string, ...children: Child[]): HTMLElement {
  const details = h("details", { class: "wb-section", open: true });
  details.append(h("summary", { class: "wb-section-title", text: title }), ...children.filter((c): c is Node | string => !!c));
  return details;
}

export function selectField<T extends string>(
  label: string,
  options: ReadonlyArray<T | readonly [T, string]>,
  value: T,
  onChange: (v: T) => void,
  id?: string,
): { root: HTMLElement; select: HTMLSelectElement } {
  const select = h("select", { class: "wb-select", "data-wb-control": id });
  for (const o of options) {
    const [v, text] = Array.isArray(o) ? o : [o, o];
    select.append(h("option", { value: v as string, text: text as string }));
  }
  select.value = value;
  select.addEventListener("change", () => onChange(select.value as T));
  const root = h("label", { class: "wb-field" }, h("span", { class: "wb-label", text: label }), select);
  return { root, select };
}

export function checkField(
  label: string,
  checked: boolean,
  onChange: (v: boolean) => void,
  id?: string,
): { root: HTMLElement; input: HTMLInputElement; mark: HTMLElement } {
  const input = h("input", { type: "checkbox", class: "wb-checkbox", "data-wb-control": id });
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  const mark = h("span", { class: "wb-override-mark", title: "Overridden (differs from preset default source)" });
  const root = h("label", { class: "wb-check" }, input, h("span", { text: label }), mark);
  return { root, input, mark };
}

export function button(text: string, onClick: () => void, opts: { id?: string; cls?: string; title?: string } = {}): HTMLButtonElement {
  const b = h("button", { type: "button", class: `wb-btn ${opts.cls ?? ""}`.trim(), "data-wb": opts.id, title: opts.title, text });
  b.addEventListener("click", onClick);
  return b;
}
