import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, createRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { EditorController } from "@raasta/core";
import { RaastaEditor, reactComponent, useRaastaEditor } from "./index.js";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;
let container: HTMLElement;

function render(el: ReturnType<typeof createElement>) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(el));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("<RaastaEditor>", () => {
  it("mounts, exposes the controller via ref and passes options through", () => {
    const ref = createRef<EditorController>();
    render(createElement(RaastaEditor, { ref, defaultValue: "# سلام", preset: "source-only", format: "md", injectStyles: false, className: "wrap" }));
    expect(ref.current).toBeTruthy();
    expect(ref.current!.getValue()).toBe("# سلام");
    expect(ref.current!.getMode()).toBe("source");
    expect(ref.current!.root.dataset.format).toBe("md");
    expect(container.querySelector(".wrap > .rst-editor")).not.toBeNull();
  });

  it("controlled value only calls setValue when it differs", () => {
    const ref = createRef<EditorController>();
    let setOuter: (v: string) => void = () => {};
    function App() {
      const [v, setV] = useState("الف");
      setOuter = setV;
      return createElement(RaastaEditor, { ref, value: v, onChange: (next: string) => setV(next), mode: "source", injectStyles: false });
    }
    render(createElement(App));
    const ed = ref.current!;
    const spy = vi.spyOn(ed, "setValue");
    act(() => ed.setValue("الف ب", { emit: true }));
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => setOuter("ج"));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(ed.getValue()).toBe("ج");
  });

  it("does not revert newer in-flight keystrokes when an earlier onChange value echoes back", () => {
    const ref = createRef<EditorController>();
    let setOuter: (v: string) => void = () => {};
    let pendingState: string | null = null;
    function App() {
      const [v, setV] = useState("سلام");
      setOuter = setV;
      return createElement(RaastaEditor, {
        ref,
        value: v,
        onChange: (next: string) => {
          // Simulate React delaying the parent state update while the user keeps typing.
          pendingState = next;
        },
        mode: "source",
        injectStyles: false,
      });
    }
    render(createElement(App));
    const ed = ref.current!;
    const spy = vi.spyOn(ed, "setValue");
    // Keystroke 1 emits "سلام ا".
    ed.setValue("سلام ا", { emit: true });
    expect(pendingState).toBe("سلام ا");
    // Keystroke 2 arrives before React commits "سلام ا".
    ed.setValue("سلام اف", { emit: true });
    // Now React commits the stale echo "سلام ا".
    act(() => setOuter("سلام ا"));
    // The wrapper must recognize "سلام ا" as an earlier echo and NOT revert "سلام اف".
    expect(ed.getValue()).toBe("سلام اف");
    expect(spy).toHaveBeenCalledTimes(2);
    // A genuine external update still applies.
    act(() => setOuter("متن جدید"));
    expect(ed.getValue()).toBe("متن جدید");
  });

  it("updates options live without recreating and reports mode changes", () => {
    const ref = createRef<EditorController>();
    const onModeChange = vi.fn();
    function App({ theme }: { theme: "light" | "dark" }) {
      return createElement(RaastaEditor, { ref, theme, mode: "wysiwyg", features: { math: true }, onModeChange, injectStyles: false });
    }
    render(createElement(App, { theme: "light" }));
    const first = ref.current!;
    act(() => root!.render(createElement(App, { theme: "dark" })));
    expect(ref.current).toBe(first);
    expect(first.root.dataset.theme).toBe("dark");
    act(() => void first.setMode("source"));
    expect(onModeChange).toHaveBeenCalledWith("source", "wysiwyg");
  });

  it("useRaastaEditor attaches to an element", () => {
    let api: ReturnType<typeof useRaastaEditor> | null = null;
    function App() {
      api = useRaastaEditor({ value: "x", mode: "source", injectStyles: false });
      return createElement("section", { ref: api.ref });
    }
    render(createElement(App));
    expect(api!.editor?.getValue()).toBe("x");
    expect(container.querySelector("section > .rst-editor")).not.toBeNull();
  });
});

describe("reactComponent", () => {
  it("renders the component with props and a children slot, updates and destroys", async () => {
    function Note(props: { tone?: string; children?: unknown }) {
      return createElement("aside", { className: `note-${props.tone}` }, props.children as never);
    }
    const spec = reactComponent(Note, { kind: "flow", hasChildren: true });
    expect(spec.name).toBe("Note");
    const el = document.createElement("div");
    document.body.append(el);
    const children = document.createDocumentFragment();
    children.append(Object.assign(document.createElement("p"), { textContent: "درون" }));
    const ctx = { props: { tone: "info" }, children, dir: "rtl" as const, locale: "fa" as const, target: "render" as const };
    let handle: ReturnType<NonNullable<typeof spec.mount>> | undefined;
    act(() => {
      handle = spec.mount!(el, ctx);
    });
    expect(el.querySelector("aside.note-info [data-rst-slot='children'] p")?.textContent).toBe("درون");
    act(() => handle!.update!({ ...ctx, props: { tone: "warning" }, children: null }));
    expect(el.querySelector("aside.note-warning [data-rst-slot='children'] p")?.textContent).toBe("درون");
    act(() => handle!.destroy!());
    await act(async () => {
      await Promise.resolve();
    });
    expect(el.querySelector("aside")).toBeNull();
  });

  it("mounts reactComponent inside RaastaEditor without React flushSync warnings", () => {
    const errors: unknown[][] = [];
    const errSpy = vi.spyOn(console, "error").mockImplementation((...args) => errors.push(args));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args) => errors.push(args));
    try {
      function Alert(props: { title?: string; children?: unknown }) {
        return createElement("div", { "data-react": "true" }, props.title, props.children as never);
      }
      const specs = [reactComponent(Alert, { kind: "flow", hasChildren: true })];
      render(
        createElement(RaastaEditor, {
          defaultValue: '<Alert title="نکته">\n\nمتن\n\n</Alert>\n',
          components: specs,
          format: "mdx",
          mode: "wysiwyg",
          features: { customJsx: true },
          injectStyles: false,
        }),
      );
      expect(container.querySelector('[data-component="Alert"] [data-react="true"]')).not.toBeNull();
      expect(errors.filter((a) => String(a[0]).includes("flushSync"))).toEqual([]);
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
