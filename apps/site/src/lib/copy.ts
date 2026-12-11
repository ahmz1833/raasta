import { t } from "../i18n";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API is unavailable on insecure origins; fall back to a selection copy.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;opacity:0;inset-inline-start:-9999px";
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** Morphs a copy button into a check mark; the label lives in `.copy-label`. */
export async function copyWithFeedback(button: HTMLElement, text: string): Promise<void> {
  const ok = await copyText(text);
  const label = button.querySelector(".copy-label");
  button.dataset.state = ok ? "copied" : "failed";
  if (label) label.textContent = ok ? t("ui.copied") : t("ui.copyFailed");
  const live = document.getElementById("live-region");
  if (live) live.textContent = ok ? t("ui.copied") : t("ui.copyFailed");
  window.setTimeout(() => {
    delete button.dataset.state;
    if (label) label.textContent = t("ui.copy");
  }, 1600);
}

/** Delegated handler for every `[data-copy]` / `[data-copy-from]` button on the page. */
export function initCopyButtons(): void {
  document.addEventListener("click", (e) => {
    const btn = (e.target as Element).closest<HTMLElement>("[data-copy], [data-copy-from]");
    if (!btn) return;
    const text = btn.dataset.copy ?? document.getElementById(btn.dataset.copyFrom!)?.textContent ?? "";
    void copyWithFeedback(btn, text);
  });
}
