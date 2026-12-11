import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { createEditor } from "@raasta/editor";
import type { ComponentRenderContext, EditorController, EditorMode, EditorOptions, MdxComponentSpec } from "@raasta/core";

export interface RaastaEditorProps extends Omit<EditorOptions, "value" | "onChange" | "className"> {
  /** Controlled value. `setValue` is only called when it differs from the editor's value. */
  value?: string;
  defaultValue?: string;
  onChange?(value: string, editor: EditorController): void;
  onModeChange?(mode: EditorMode, previous: EditorMode): void;
  /** Class of the wrapper element; use `editorClassName` for the `.rst-editor` root. */
  className?: string;
  editorClassName?: string;
  style?: CSSProperties;
}

/** Structural equality for option objects so inline literals don't rebuild the editor each render. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function useOptionSync(editor: EditorController | null, options: EditorOptions) {
  const prev = useRef(options);
  useEffect(() => {
    if (!editor) return;
    const changed: Partial<EditorOptions> = {};
    const keys = new Set([...Object.keys(prev.current), ...Object.keys(options)]) as Set<keyof EditorOptions>;
    for (const k of keys) if (!same(prev.current[k], options[k])) (changed as Record<string, unknown>)[k] = options[k];
    prev.current = options;
    if (Object.keys(changed).length) editor.updateOptions(changed);
  });
}

/** Imperative alternative to `<RaastaEditor>`: attach `ref` to any element. */
export function useRaastaEditor(options: EditorOptions = {}): { ref: (el: HTMLElement | null) => void; editor: EditorController | null } {
  const [editor, setEditor] = useState<EditorController | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const current = useRef<EditorController | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    current.current?.destroy();
    current.current = el ? createEditor(el, { ...latest.current, onChange: (v, e) => latest.current.onChange?.(v, e) }) : null;
    setEditor(current.current);
  }, []);
  const { value: _v, onChange: _c, ...rest } = options;
  useOptionSync(editor, rest);
  return { ref, editor };
}

export const RaastaEditor = forwardRef<EditorController | null, RaastaEditorProps>(function RaastaEditor(props, ref) {
  const { value, defaultValue, onChange, onModeChange, className, editorClassName, style, ...options } = props;
  const host = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<EditorController | null>(null);
  const callbacks = useRef({ onChange, onModeChange });
  callbacks.current = { onChange, onModeChange };
  const inFlight = useRef<string[]>([]);
  useImperativeHandle(ref, () => editor as EditorController, [editor]);

  useLayoutEffect(() => {
    inFlight.current = [];
    const ed = createEditor(host.current!, {
      ...options,
      className: editorClassName,
      value: value ?? defaultValue ?? "",
      onChange: (v, e) => {
        inFlight.current.push(v);
        if (inFlight.current.length > 64) inFlight.current.shift();
        callbacks.current.onChange?.(v, e);
      },
    });
    const off = ed.on("modeChange", ({ mode, previous }) => callbacks.current.onModeChange?.(mode, previous));
    setEditor(ed);
    return () => {
      off();
      ed.destroy();
      setEditor(null);
    };
    // Created once; later prop changes go through updateOptions / setValue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useOptionSync(editor, { ...options, className: editorClassName });

  useEffect(() => {
    if (!editor || value === undefined) return;
    const idx = inFlight.current.lastIndexOf(value);
    if (idx !== -1) {
      // Echo of an earlier onChange; skip setValue so newer in-flight keystrokes are not reverted.
      inFlight.current.splice(0, idx + 1);
      return;
    }
    inFlight.current.length = 0;
    if (value !== editor.getValue()) editor.setValue(value);
  }, [editor, value]);

  return createElement("div", { ref: host, className, style });
});

export interface ReactComponentOptions extends Omit<MdxComponentSpec, "name" | "render" | "mount"> {
  /** Defaults to the component's `displayName` / function name. */
  name?: string;
}

type SlotProps = { kind: "flow" | "text"; fragment: DocumentFragment | null };

function Slot({ kind, fragment }: SlotProps) {
  const ref = useCallback(
    (el: HTMLElement | null) => {
      // Renderer children arrive as a detached fragment; WYSIWYG fills the slot itself (fragment is null).
      if (el && fragment && fragment.childNodes.length) el.replaceChildren(fragment);
    },
    [fragment],
  );
  return createElement(kind === "text" ? "span" : "div", { ref, "data-rst-slot": "children", className: "rst-slot" });
}

/**
 * Wrap a React component as an `MdxComponentSpec`. It receives the MDX props plus `children`, an
 * element marked `data-rst-slot="children"` where the editor / renderer places the MDX children.
 */
export function reactComponent<P extends object>(
  Component: ComponentType<P & { children?: ReactNode }>,
  options: ReactComponentOptions,
): MdxComponentSpec {
  const name = options.name ?? Component.displayName ?? Component.name;
  return {
    ...options,
    name,
    mount(el: HTMLElement, ctx: ComponentRenderContext) {
      const root = createRoot(el);
      let disposed = false;
      const draw = (c: ComponentRenderContext) => {
        if (disposed) return;
        const children = options.hasChildren ? createElement(Slot, { kind: options.kind, fragment: c.children }) : undefined;
        // Avoid flushSync: mount often runs inside a parent React commit (useLayoutEffect),
        // and WYSIWYG's MutationObserver + Slot's ref handle async slot attachment.
        root.render(createElement(Component, { ...(c.props as P) }, children));
      };
      draw(ctx);
      return {
        update: draw,
        destroy() {
          disposed = true;
          // Unmounting synchronously while another root renders triggers React warnings.
          queueMicrotask(() => root.unmount());
        },
      };
    },
  };
}
