/**
 * Simulates a VS Code custom-editor webview: strict CSP (see webview.html), host theme
 * variables, a fake `acquireVsCodeApi` channel, and external edits arriving as messages.
 * CSS is linked from the HTML (not imported) so the page itself never needs inline styles.
 */
import type { EditorController, EditorOptions } from "@raasta/core";
import { createMockAssets } from "./assets";
import { sampleComponents } from "./components";
import { fixtureFormat, fixtureSources } from "./fixtures";

interface CspViolation {
  directive: string;
  blocked: string;
  sample: string;
  source: string;
}

interface WebviewHooks {
  editor: EditorController | null;
  ready: Promise<void>;
  violations: CspViolation[];
  /** Messages the webview posted to the (fake) extension host. */
  posted: unknown[];
  externalEdit(kind: "append" | "prepend"): void;
}

const violations: CspViolation[] = [];
const statusEl = document.querySelector<HTMLElement>("[data-wb=csp-status]")!;
const logEl = document.querySelector<HTMLElement>("[data-wb=host-log]")!;

function renderStatus() {
  statusEl.textContent = violations.length ? `${violations.length} CSP violation(s)` : "No CSP violations";
  statusEl.dataset.state = violations.length ? "violations" : "ok";
}

document.addEventListener("securitypolicyviolation", (e) => {
  violations.push({ directive: e.effectiveDirective || e.violatedDirective, blocked: e.blockedURI, sample: e.sample, source: `${e.sourceFile}:${e.lineNumber}` });
  renderStatus();
  log(`CSP violation: ${e.effectiveDirective} blocked ${e.blockedURI || "inline"} ${e.sample ? `(${e.sample.slice(0, 60)})` : ""}`);
});
renderStatus();

function log(line: string) {
  logEl.textContent = `${new Date().toLocaleTimeString("en-GB", { hour12: false })}  ${line}\n${logEl.textContent ?? ""}`.slice(0, 8000);
}

/** Stand-in for VS Code's `acquireVsCodeApi()`; the real one posts to the extension host. */
const posted: unknown[] = [];
const vscode = {
  postMessage(msg: unknown) {
    posted.push(msg);
    const m = msg as { type: string; text?: string };
    log(`→ host ${m.type}${m.text !== undefined ? ` (${m.text.length} chars)` : ""}`);
  },
};

let resolveReady!: () => void;
let rejectReady!: (e: unknown) => void;
const ready = new Promise<void>((res, rej) => {
  resolveReady = res;
  rejectReady = rej;
});
ready.catch(() => {});

const hooks: WebviewHooks = {
  editor: null,
  ready,
  violations,
  posted,
  externalEdit(kind) {
    window.postMessage({ type: "externalEdit", kind }, location.origin);
  },
};
Object.defineProperty(window, "__raastaWebview", { value: hooks, configurable: true });

function applyExternalEdit(kind: "append" | "prepend") {
  const editor = hooks.editor;
  if (!editor) return;
  const current = editor.getValue();
  const next =
    kind === "append"
      ? `${current.replace(/\n*$/, "")}\n\nاین پاراگراف بیرون از ویرایشگر (مثلاً با git pull) افزوده شد.\n`
      : `> ویرایش بیرونی در آغاز سند\n\n${current}`;
  // The document on disk changed, so the new text is also the clean baseline.
  editor.setValue(next, { markClean: true });
  log(`← host externalEdit:${kind}`);
}

window.addEventListener("message", (e) => {
  if (e.origin !== location.origin) return;
  const msg = e.data as { type?: string; kind?: "append" | "prepend" };
  if (msg?.type === "externalEdit" && (msg.kind === "append" || msg.kind === "prepend")) applyExternalEdit(msg.kind);
});

document.querySelector("[data-wb=external-append]")!.addEventListener("click", () => hooks.externalEdit("append"));
document.querySelector("[data-wb=external-prepend]")!.addEventListener("click", () => hooks.externalEdit("prepend"));
document.querySelector("[data-wb=toggle-vscode-theme]")!.addEventListener("click", () => {
  const dark = document.body.classList.toggle("vscode-dark");
  document.body.classList.toggle("vscode-light", !dark);
  document.body.dataset.vscodeThemeKind = dark ? "vscode-dark" : "vscode-light";
  hooks.editor?.updateOptions({ theme: dark ? "dark" : "light" });
});

const params = new URLSearchParams(location.search);
const fixture = params.get("fixture") ?? "bidi-basics";
const value = fixtureSources[fixture] ?? "";
const format = (params.get("format") as EditorOptions["format"]) ?? fixtureFormat(fixture) ?? "mdx";

(params.get("impl") === "stub" ? import("./stub-editor").then((m) => ({ createEditor: m.createStubEditor })) : import("@raasta/editor"))
  .then((mod) => {
    const createEditor = (mod as { createEditor?: (t: HTMLElement, o?: EditorOptions) => EditorController }).createEditor;
    if (typeof createEditor !== "function") throw new Error("@raasta/editor does not export createEditor yet");
    const nonceMeta = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]');
    const styleNonce = nonceMeta?.nonce || nonceMeta?.getAttribute("nonce") || "raasta-wb";
    const editor = createEditor(document.getElementById("wb-webview-host")!, {
      preset: (params.get("preset") as EditorOptions["preset"]) ?? "cms",
      format,
      mode: (params.get("mode") as EditorOptions["mode"]) ?? undefined,
      value,
      theme: "dark",
      styleNonce,
      components: sampleComponents,
      assets: createMockAssets().adapter,
    });
    hooks.editor = editor;
    editor.on("change", ({ value: text, dirty }) => vscode.postMessage({ type: "edit", text, dirty }));
    vscode.postMessage({ type: "ready" });
    requestAnimationFrame(() => resolveReady());
  })
  .catch((err: unknown) => {
    log(`Editor failed: ${err instanceof Error ? err.message : String(err)}`);
    rejectReady(err);
  });
