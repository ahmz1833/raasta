import { afterEach, describe, expect, it, vi } from "vitest";
import "../src/element.js";
import { defineRaastaElement, type RaastaEditorElement } from "../src/element.js";

const tick = () => new Promise<void>((r) => setTimeout(r, 40));

afterEach(() => {
  document.body.replaceChildren();
});

function make(html: string): RaastaEditorElement {
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  document.body.append(wrap);
  return wrap.querySelector("raasta-editor, x-editor") as RaastaEditorElement;
}

describe("<raasta-editor>", () => {
  it("auto-defines on import and is idempotent", () => {
    expect(customElements.get("raasta-editor")).toBeTruthy();
    expect(() => defineRaastaElement()).not.toThrow();
    defineRaastaElement("x-editor");
    expect(customElements.get("x-editor")).toBeTruthy();
  });

  it("maps attributes to options", () => {
    const el = make(`<raasta-editor preset="compact" locale="en" theme="dark" value="# Hi" readonly format="md"></raasta-editor>`);
    const ed = el.editor!;
    expect(ed).toBeTruthy();
    expect(ed.root.dataset.preset).toBe("compact");
    expect(ed.root.dataset.theme).toBe("dark");
    expect(ed.root.dataset.format).toBe("md");
    expect(ed.getOptions().locale).toBe("en");
    expect(ed.getOptions().readOnly).toBe(true);
    expect(el.value).toBe("# Hi");
    el.setAttribute("theme", "light");
    expect(ed.root.dataset.theme).toBe("light");
    el.removeAttribute("readonly");
    expect(ed.getOptions().readOnly).toBe(false);
  });

  it("reads an inline <textarea> as the initial value", () => {
    const el = make(`<raasta-editor mode="source"><textarea>سلام **دنیا**</textarea></raasta-editor>`);
    expect(el.value).toBe("سلام **دنیا**");
    expect(el.querySelector(":scope > textarea")).toBeNull();
  });

  it("value / options properties before and after connection", () => {
    const el = document.createElement("raasta-editor") as RaastaEditorElement;
    el.value = "قبل";
    el.options = { preset: "obsidian", features: { math: false } };
    document.body.append(el);
    expect(el.editor!.getValue()).toBe("قبل");
    expect(el.editor!.getOptions().presetName).toBe("obsidian");
    expect(el.editor!.getOptions().features.math).toBe(false);
    el.value = "بعد";
    expect(el.editor!.getValue()).toBe("بعد");
    el.options = { preset: "cms" };
    expect(el.editor!.root.dataset.preset).toBe("cms");
  });

  it("dispatches raasta-change and input on edits, raasta-mode-change on mode switch", async () => {
    const el = make(`<raasta-editor mode="source" value="a"></raasta-editor>`);
    const changes = vi.fn();
    const inputs = vi.fn();
    const modes = vi.fn();
    el.addEventListener("raasta-change", (e) => changes((e as CustomEvent).detail));
    el.addEventListener("input", inputs);
    el.addEventListener("raasta-mode-change", (e) => modes((e as CustomEvent).detail));
    el.editor!.setValue("ab", { emit: true });
    expect(changes).toHaveBeenCalledWith({ value: "ab", dirty: true });
    expect(inputs).toHaveBeenCalled();
    el.editor!.setMode("split");
    expect(modes).toHaveBeenCalledWith({ mode: "split", previous: "source" });
    await tick();
  });

  it("participates in forms: value, reset, disabled", () => {
    const form = document.createElement("form");
    form.innerHTML = `<raasta-editor name="body" value="اولیه" mode="source"></raasta-editor>`;
    document.body.append(form);
    const el = form.querySelector("raasta-editor") as RaastaEditorElement;
    // jsdom lacks form-associated custom elements; the callbacks are exercised directly there.
    const native = el.form === form;
    el.value = "تغییر";
    if (native) expect(new FormData(form).get("body")).toBe("تغییر");
    if (native) form.reset();
    else (el as unknown as { formResetCallback(): void }).formResetCallback();
    expect(el.value).toBe("اولیه");
    expect(el.editor!.isDirty()).toBe(false);
    const fs = document.createElement("fieldset");
    form.append(fs);
    fs.append(el);
    fs.disabled = true;
    if (!native) (el as unknown as { formDisabledCallback(d: boolean): void }).formDisabledCallback(true);
    expect(el.editor!.getOptions().readOnly).toBe(true);
  });

  it("destroys the editor when removed but survives moves", async () => {
    const el = make(`<raasta-editor value="x"></raasta-editor>`);
    const ed = el.editor!;
    const other = document.createElement("div");
    document.body.append(other);
    other.append(el);
    await tick();
    expect(el.editor).toBe(ed);
    el.remove();
    await tick();
    expect(el.editor).toBeNull();
    expect(el.value).toBe("x");
  });
});
