import { diffLines } from "diff";
import {
  createComponentRegistry,
  createPipeline,
  pipelineOptionsFrom,
  type Diagnostic,
  type EditorController,
  type EditorEventName,
  type MdxComponentSpec,
  type SelectionInfo,
} from "@raasta/core";

export interface LoggedEvent {
  t: number;
  name: EditorEventName | "keyboard";
  payload: unknown;
}

const LOGGED: EditorEventName[] = [
  "change",
  "modeChange",
  "modeBlocked",
  "diagnostics",
  "selectionChange",
  "focus",
  "blur",
  "uploadStart",
  "uploadProgress",
  "uploadEnd",
  "ready",
  "destroy",
];

export const TABS = [
  ["output", "Output"],
  ["mdast", "mdast"],
  ["diff", "Diff"],
  ["diagnostics", "Diagnostics"],
  ["events", "Events"],
  ["selection", "Selection"],
  ["keyboard", "Keyboard"],
] as const;

export type InspectorTab = (typeof TABS)[number][0];

const MAX_EVENTS = 400;
const MAX_KEYS = 60;
const MAX_JSON = 400_000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** File objects and DOM nodes do not stringify usefully. */
function summarize(payload: unknown): unknown {
  if (payload == null || typeof payload !== "object") return payload;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (typeof File !== "undefined" && v instanceof File) out[k] = { file: v.name, size: v.size, type: v.type };
    else if (v instanceof Error) out[k] = { error: v.message };
    else if (k === "value" && typeof v === "string") out[k] = v.length > 80 ? `${v.slice(0, 80)}… (${v.length} chars)` : v;
    else if (k === "diagnostics" && Array.isArray(v)) out[k] = v.map((d: Diagnostic) => `${d.line}:${d.column} ${d.code}`);
    else out[k] = v;
  }
  return out;
}

function stripPositions(key: string, value: unknown): unknown {
  return key === "position" ? undefined : value;
}

const time = (t: number) => {
  const d = new Date(t);
  return `${d.toLocaleTimeString("en-GB", { hour12: false })}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

const visibleInvisibles = (s: string) =>
  s.replace(/‌/g, "⟨ZWNJ⟩").replace(/‍/g, "⟨ZWJ⟩").replace(/‎/g, "⟨LRM⟩").replace(/‏/g, "⟨RLM⟩").replace(/ /g, "⟨NBSP⟩");

export class Inspector {
  readonly root: HTMLElement;
  readonly events: LoggedEvent[] = [];
  private readonly body: HTMLElement;
  private readonly badge: HTMLElement;
  private readonly tabButtons = new Map<string, HTMLButtonElement>();
  private editor: EditorController | null = null;
  private unsubs: Array<() => void> = [];
  private baseline = "";
  private tab: InspectorTab;
  private scheduled = 0;
  private keyLog: string[] = [];
  private showPositions = false;
  private showInvisibleMarks = true;

  constructor(
    private readonly components: MdxComponentSpec[],
    initialTab: string,
    private readonly onTabChange: (tab: InspectorTab) => void,
  ) {
    this.tab = (TABS.some(([id]) => id === initialTab) ? initialTab : "output") as InspectorTab;
    this.root = el("aside", "wb-inspector");
    this.root.setAttribute("data-wb", "inspector");
    const head = el("div", "wb-inspector-head");
    const tabs = el("div", "wb-tabs");
    tabs.setAttribute("role", "tablist");
    for (const [id, label] of TABS) {
      const b = el("button", "wb-tab", label);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("data-wb-tab", id);
      b.addEventListener("click", () => this.setTab(id));
      this.tabButtons.set(id, b);
      tabs.append(b);
    }
    this.badge = el("span", "wb-badge");
    this.badge.setAttribute("data-wb", "roundtrip-badge");
    head.append(tabs, this.badge);
    this.body = el("div", "wb-inspector-body");
    this.root.append(head, this.body);
    this.setTab(this.tab);
  }

  setTab(tab: InspectorTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) b.setAttribute("aria-selected", String(id === tab));
    this.onTabChange(tab);
    this.render();
  }

  setBaseline(text: string): void {
    this.baseline = text;
    this.schedule();
  }

  getBaseline(): string {
    return this.baseline;
  }

  attach(editor: EditorController): void {
    this.detach();
    this.editor = editor;
    for (const name of LOGGED) {
      this.unsubs.push(
        editor.on(name, (payload) => {
          this.log(name, payload);
          this.schedule();
        }),
      );
    }
    const onKey = (e: Event) => this.recordKey(e);
    const types = ["keydown", "keyup", "beforeinput", "input", "compositionstart", "compositionupdate", "compositionend"];
    for (const t of types) editor.root.addEventListener(t, onKey, true);
    this.unsubs.push(() => types.forEach((t) => editor.root.removeEventListener(t, onKey, true)));
    this.schedule();
  }

  detach(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.editor = null;
  }

  log(name: LoggedEvent["name"], payload: unknown): void {
    this.events.push({ t: Date.now(), name, payload: summarize(payload) });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  private recordKey(e: Event): void {
    const parts: string[] = [time(Date.now()), e.type.padEnd(17)];
    if (e instanceof KeyboardEvent) {
      const mods = [e.ctrlKey && "Ctrl", e.metaKey && "Meta", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean).join("+");
      parts.push(`key=${JSON.stringify(e.key)} code=${e.code}${mods ? ` mods=${mods}` : ""}${e.isComposing ? " composing" : ""}${e.repeat ? " repeat" : ""}`);
    } else if (e instanceof InputEvent) {
      parts.push(`inputType=${e.inputType} data=${JSON.stringify(e.data && visibleInvisibles(e.data))}${e.isComposing ? " composing" : ""}`);
    } else if (e instanceof CompositionEvent) {
      parts.push(`data=${JSON.stringify(e.data)}`);
    }
    this.keyLog.unshift(parts.join(" "));
    if (this.keyLog.length > MAX_KEYS) this.keyLog.length = MAX_KEYS;
    if (this.tab === "keyboard") this.schedule();
  }

  schedule(): void {
    if (this.scheduled) return;
    this.scheduled = requestAnimationFrame(() => {
      this.scheduled = 0;
      this.render();
    });
  }

  private value(): string {
    try {
      return this.editor?.getValue() ?? "";
    } catch (err) {
      return `/* getValue() threw: ${(err as Error).message} */`;
    }
  }

  private render(): void {
    // Hidden (chrome=minimal / closed drawer): skip work so tests and perf runs are not skewed.
    if (!this.root.isConnected || this.root.offsetParent === null) return;
    const value = this.value();
    const identical = value === this.baseline;
    this.badge.textContent = identical ? "byte-identical ✓" : `drift: ${value.length - this.baseline.length >= 0 ? "+" : ""}${value.length - this.baseline.length} chars`;
    this.badge.dataset.state = identical ? "ok" : "drift";
    this.body.replaceChildren(this.renderTab(value));
  }

  private renderTab(value: string): Node {
    switch (this.tab) {
      case "output":
        return this.pre(value, "output");
      case "mdast":
        return this.renderMdast(value);
      case "diff":
        return this.renderDiff(value);
      case "diagnostics":
        return this.renderDiagnostics();
      case "events":
        return this.renderEvents();
      case "selection":
        return this.renderSelection();
      case "keyboard":
        return this.pre(this.keyLog.join("\n") || "Type in the editor to record keyboard/input/composition events.", "keyboard", "ltr");
    }
  }

  private pre(text: string, id: string, dir: "auto" | "ltr" = "auto"): HTMLElement {
    const pre = el("pre", "wb-pre", text);
    pre.setAttribute("data-wb-output", id);
    pre.dir = dir;
    return pre;
  }

  private renderMdast(value: string): Node {
    const wrap = el("div", "wb-stack");
    const bar = el("label", "wb-check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = this.showPositions;
    cb.addEventListener("change", () => {
      this.showPositions = cb.checked;
      this.render();
    });
    bar.append(cb, " include positions");
    let text: string;
    try {
      const opts = this.editor ? pipelineOptionsFrom(this.editor.getOptions()) : {};
      const pipeline = createPipeline({ ...opts, registry: createComponentRegistry(this.components) });
      const res = pipeline.parse(value);
      text = JSON.stringify({ ok: res.ok, diagnostics: res.diagnostics, tree: res.tree }, this.showPositions ? undefined : stripPositions, 2);
      if (text.length > MAX_JSON) text = `${text.slice(0, MAX_JSON)}\n… truncated (${text.length} chars)`;
    } catch (err) {
      text = `parse threw: ${(err as Error).stack ?? err}`;
    }
    wrap.append(bar, this.pre(text, "mdast", "ltr"));
    return wrap;
  }

  private renderDiff(value: string): Node {
    const wrap = el("div", "wb-stack");
    const bar = el("label", "wb-check");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = this.showInvisibleMarks;
    cb.addEventListener("change", () => {
      this.showInvisibleMarks = cb.checked;
      this.render();
    });
    bar.append(cb, " mark invisible characters");
    wrap.append(bar);
    if (value === this.baseline) {
      const ok = el("p", "wb-ok", "byte-identical ✓ — output equals the loaded input.");
      ok.setAttribute("data-wb", "diff-identical");
      wrap.append(ok);
      return wrap;
    }
    const pre = el("pre", "wb-pre wb-diff");
    pre.setAttribute("data-wb-output", "diff");
    pre.dir = "auto";
    const fmt = (s: string) => (this.showInvisibleMarks ? visibleInvisibles(s) : s);
    for (const part of diffLines(this.baseline, value)) {
      const kind = part.added ? "add" : part.removed ? "del" : "same";
      const lines = part.value.replace(/\n$/, "").split("\n");
      // Long unchanged runs are collapsed so drift stays visible.
      const shown = kind === "same" && lines.length > 6 ? [...lines.slice(0, 2), `… ${lines.length - 4} unchanged lines …`, ...lines.slice(-2)] : lines;
      for (const line of shown) {
        const row = el("div", `wb-diff-${kind}`, `${kind === "add" ? "+" : kind === "del" ? "-" : " "} ${fmt(line)}`);
        pre.append(row);
      }
    }
    wrap.append(pre);
    return wrap;
  }

  private renderDiagnostics(): Node {
    let diags: Diagnostic[] = [];
    try {
      diags = this.editor?.validate() ?? [];
    } catch (err) {
      return this.pre(`validate() threw: ${(err as Error).message}`, "diagnostics");
    }
    if (!diags.length) {
      const p = el("p", "wb-ok", "No diagnostics.");
      p.setAttribute("data-wb", "no-diagnostics");
      return p;
    }
    const list = el("ul", "wb-diag-list");
    list.setAttribute("data-wb-output", "diagnostics");
    for (const d of diags) {
      const li = el("li", `wb-diag wb-diag--${d.severity}`);
      li.append(el("code", "", `${d.line}:${d.column}`), " ", el("strong", "", d.code), " ", el("span", "", d.message));
      li.addEventListener("click", () => {
        if (!this.editor) return;
        if (this.editor.getMode() === "wysiwyg") this.editor.setMode("source");
        this.editor.getEngine()?.setCursorLine(d.line);
        this.editor.focus();
      });
      list.append(li);
    }
    return list;
  }

  private renderEvents(): Node {
    const wrap = el("div", "wb-stack");
    const clear = el("button", "wb-btn wb-btn--small", "Clear");
    clear.type = "button";
    clear.addEventListener("click", () => {
      this.events.length = 0;
      this.render();
    });
    const lines = this.events
      .slice(-150)
      .reverse()
      .map((e) => `${time(e.t)}  ${e.name.padEnd(15)} ${e.payload === undefined ? "" : JSON.stringify(e.payload)}`);
    wrap.append(clear, this.pre(lines.join("\n") || "No events yet.", "events", "ltr"));
    return wrap;
  }

  private renderSelection(): Node {
    let info: SelectionInfo | null = null;
    try {
      info = this.editor?.getSelectionInfo() ?? null;
    } catch (err) {
      return this.pre(`getSelectionInfo() threw: ${(err as Error).message}`, "selection");
    }
    if (!info) return this.pre("No editor.", "selection");
    const dl = el("dl", "wb-dl");
    dl.setAttribute("data-wb-output", "selection");
    const row = (k: string, v: string) => dl.append(el("dt", "", k), el("dd", "", v));
    row("mode", this.editor?.getMode() ?? "-");
    row("line", String(info.line));
    row("dir", info.dir);
    row("dirOverride", info.dirOverride);
    row("empty", String(info.empty));
    row("selectedChars", String(info.selectedChars));
    row("nearZwnj", String(info.nearZwnj));
    row(
      "active",
      Object.entries(info.active)
        .filter(([, v]) => v !== false && v !== undefined)
        .map(([k, v]) => (v === true ? k : `${k}=${v}`))
        .join(", ") || "—",
    );
    const dom = window.getSelection();
    if (dom && dom.rangeCount) {
      row("dom anchor", `${dom.anchorNode?.nodeName ?? "-"} @ ${dom.anchorOffset}`);
      row("dom focus", `${dom.focusNode?.nodeName ?? "-"} @ ${dom.focusOffset}`);
    }
    return dl;
  }
}
