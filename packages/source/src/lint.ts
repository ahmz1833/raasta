import { linter, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import type { Text } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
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

export function toCmDiagnostic(d: Diagnostic, docLength: number, t: Translate): CmDiagnostic {
  let from = Math.max(0, Math.min(d.from, docLength));
  let to = Math.max(from, Math.min(d.to, docLength));
  if (from === to) {
    if (to < docLength) to++;
    else if (from > 0) from--;
  }
  return { from, to, severity: d.severity, message: localizeDiagnostic(d, t), source: d.code };
}

export function lintExtension(cache: DiagnosticsCache, t: () => Translate, delay = 300): Extension {
  return linter(
    (view) => {
      const doc = view.state.doc;
      return cache.get(doc).map((d) => toCmDiagnostic(d, doc.length, t()));
    },
    { delay },
  );
}
