import { diagnosticCount, forceLinting, linter, setDiagnostics, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import type { Extension, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { Diagnostic, MdxPipeline } from "@raasta/core";

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Caches `pipeline.validate` per document so the linter and `getDiagnostics()` share one run. */
export class DiagnosticsCache {
  private doc: Text | null = null;
  private value: Diagnostic[] = [];
  constructor(private pipeline: () => MdxPipeline) {}

  get(doc: Text): Diagnostic[] {
    if (this.doc !== doc) {
      let result: Diagnostic[];
      try {
        result = this.pipeline().validate(doc.toString());
      } catch {
        result = [];
      }
      this.doc = doc;
      this.value = result;
    }
    return this.value;
  }

  reset(): void {
    this.doc = null;
  }
}

/** Localized message; falls back to the pipeline message when the catalog template needs params we lack. */
export function localizeDiagnostic(d: Diagnostic, t: Translate): string {
  const key = `diag.${d.code}`;
  const msg = t(key, { detail: d.message, ...d.params });
  return msg === key || /\{\w+\}/.test(msg) ? d.message : msg;
}

/**
 * Clamp a pipeline diagnostic onto a non-empty, non-linebreak range when possible.
 * `@codemirror/lint` turns empty or newline-only ranges into zero-width point widgets
 * instead of `.cm-lintRange-*` underlines.
 */
export function toCmDiagnostic(d: Diagnostic, doc: Text, t: Translate): CmDiagnostic {
  const docLength = doc.length;
  let from = Math.max(0, Math.min(d.from, docLength));
  let to = Math.max(from, Math.min(d.to, docLength));
  if (docLength > 0 && (from === to || /^\n+$/.test(doc.sliceString(from, to)))) {
    const line = doc.lineAt(from);
    if (line.from < line.to) {
      if (from < line.to) to = from + 1;
      else {
        from = line.to - 1;
        to = line.to;
      }
    } else {
      let found = false;
      for (let n = line.number - 1; n >= 1; n--) {
        const prev = doc.line(n);
        if (prev.from < prev.to) {
          from = prev.to - 1;
          to = prev.to;
          found = true;
          break;
        }
      }
      if (!found) {
        for (let n = line.number + 1; n <= doc.lines; n++) {
          const next = doc.line(n);
          if (next.from < next.to) {
            from = next.from;
            to = next.from + 1;
            break;
          }
        }
      }
    }
  }
  return { from, to, severity: d.severity, message: localizeDiagnostic(d, t), source: d.code };
}

export function computeCmDiagnostics(doc: Text, cache: DiagnosticsCache, t: Translate): CmDiagnostic[] {
  return cache.get(doc).map((d) => toCmDiagnostic(d, doc, t));
}

/** Synchronously push the current document's diagnostics into CodeMirror's lint state. */
export function syncLintDiagnostics(view: EditorView, cache: DiagnosticsCache, t: Translate): void {
  const next = computeCmDiagnostics(view.state.doc, cache, t);
  if (next.length > 0 || diagnosticCount(view.state) > 0) {
    view.dispatch(setDiagnostics(view.state, next));
  }
}

export { forceLinting };

export function lintExtension(cache: DiagnosticsCache, t: () => Translate, delay = 300): Extension {
  return linter((view) => computeCmDiagnostics(view.state.doc, cache, t()), { delay });
}
