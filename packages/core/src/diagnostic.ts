import type { Position } from "unist";
import { createTranslator } from "./i18n/index.js";
import { en } from "./i18n/en.js";
import type { Diagnostic, DiagnosticCode } from "./types.js";

const t = createTranslator(en);

/** English message for a diagnostic code; UIs re-localize via `diag.<code>` and `params`. */
export function diagnosticMessage(code: DiagnosticCode, params?: Record<string, string | number>): string {
  return t(`diag.${code}`, params);
}

export function makeDiagnostic(
  position: Position | undefined,
  severity: Diagnostic["severity"],
  code: DiagnosticCode,
  params?: Record<string, string | number>,
  message?: string,
): Diagnostic {
  const start = position?.start;
  const end = position?.end;
  const from = start?.offset ?? 0;
  const d: Diagnostic = {
    from,
    to: Math.max(from, end?.offset ?? from),
    line: start?.line ?? 1,
    column: start?.column ?? 1,
    severity,
    code,
    message: message ?? diagnosticMessage(code, params),
  };
  if (params) d.params = params;
  return d;
}
