import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/700.css";
import "./styles.css";
import { StrictMode, useMemo, useRef, useState, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type { EditorController, EditorPresetName, MdxComponentSpec } from "@raasta/core";
import { createMockAssets } from "./assets";
import { fixtureFormat, fixtureList, fixtureSources } from "./fixtures";
import { reactSpecs } from "./react-components";

type RaastaModule = {
  RaastaEditor: ComponentType<Record<string, unknown>>;
  reactComponent: (component: ComponentType<any>, spec: Omit<MdxComponentSpec, "render" | "mount">) => MdxComponentSpec;
};

const mock = createMockAssets();

function App({ lib }: { lib: RaastaModule }) {
  const { RaastaEditor, reactComponent } = lib;
  const params = new URLSearchParams(location.search);
  const [fixture, setFixture] = useState(params.get("fixture") ?? "jsx-components");
  const [preset, setPreset] = useState<EditorPresetName>((params.get("preset") as EditorPresetName) ?? "cms");
  const [value, setValue] = useState(fixtureSources[fixture] ?? "");
  const [changes, setChanges] = useState(0);
  const editorRef = useRef<EditorController | null>(null);
  const components = useMemo(() => reactSpecs.map(([C, spec]) => reactComponent(C, spec)), [reactComponent]);

  const load = (id: string) => {
    setFixture(id);
    setValue(fixtureSources[id] ?? "");
  };

  return (
    <>
      <header className="wb-simple-header">
        <h1 className="wb-title">
          Raasta <span className="wb-title-sub">React</span>
        </h1>
        <nav className="wb-nav">
          <a href="./index.html">Vanilla</a>
          <a href="./react.html" aria-current="page">React</a>
          <a href="./element.html">Web Component</a>
        </nav>
      </header>
      <div className="wb-panel">
        <div className="wb-row wb-row--wrap">
          <label className="wb-field">
            <span className="wb-label">Fixture</span>
            <select className="wb-select" data-wb-control="fixture" value={fixture} onChange={(e) => load(e.target.value)}>
              {fixtureList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          </label>
          <label className="wb-field">
            <span className="wb-label">Preset</span>
            <select className="wb-select" data-wb-control="preset" value={preset} onChange={(e) => setPreset(e.target.value as EditorPresetName)}>
              {["cms", "obsidian", "typora", "compact", "source-only"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <RaastaEditor
          key={`${preset}:${fixtureFormat(fixture) ?? "mdx"}`}
          ref={(ed: EditorController | null) => {
            editorRef.current = ed;
            (window as unknown as { __raastaReact?: unknown }).__raastaReact = { editor: ed };
          }}
          preset={preset}
          mode={params.get("mode") ?? undefined}
          format={fixtureFormat(fixture) ?? "mdx"}
          value={value}
          onChange={(v: string) => {
            setValue(v);
            setChanges((n) => n + 1);
          }}
          components={components}
          assets={mock.adapter}
        />
        <h2 className="wb-subtitle">
          Controlled value <small data-wb="change-count">({changes} changes)</small>
        </h2>
        <pre className="wb-pre" data-wb-output="react-value" dir="auto">
          {value}
        </pre>
      </div>
    </>
  );
}

const rootEl = document.getElementById("wb-react-root")!;
import("@raasta/react")
  .then((mod) => {
    const lib = mod as unknown as Partial<RaastaModule>;
    if (typeof lib.RaastaEditor !== "function" && typeof lib.RaastaEditor !== "object") throw new Error("@raasta/react does not export RaastaEditor yet");
    if (typeof lib.reactComponent !== "function") throw new Error("@raasta/react does not export reactComponent yet");
    createRoot(rootEl).render(
      <StrictMode>
        <App lib={lib as RaastaModule} />
      </StrictMode>,
    );
  })
  .catch((err: unknown) => {
    rootEl.textContent = `Failed to load @raasta/react: ${err instanceof Error ? err.message : String(err)}`;
    rootEl.setAttribute("data-wb", "error");
    console.error(err);
  });
