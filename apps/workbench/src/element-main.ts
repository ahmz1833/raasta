import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/700.css";
import "./styles.css";

const form = document.getElementById("wb-form") as HTMLFormElement;
const out = document.getElementById("wb-submitted")!;
const status = { submissions: 0, ready: false, error: null as string | null };
Object.defineProperty(window, "__raastaElement", { value: status, configurable: true });

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(form);
  const entries: Record<string, string> = {};
  for (const [k, v] of data) entries[k] = typeof v === "string" ? v : `[File ${v.name}]`;
  status.submissions++;
  out.textContent = JSON.stringify(entries, null, 2);
  out.setAttribute("data-submissions", String(status.submissions));
});

import("@raasta/editor/element")
  .then(async (mod) => {
    const define = (mod as { defineRaastaElement?: (tag?: string) => void }).defineRaastaElement;
    if (typeof define !== "function") throw new Error("@raasta/editor/element does not export defineRaastaElement yet");
    define();
    await customElements.whenDefined("raasta-editor");
    status.ready = true;
    document.body.dataset.wbReady = "true";
  })
  .catch((err: unknown) => {
    status.error = String(err);
    out.textContent = `Failed to load <raasta-editor>: ${err instanceof Error ? err.message : String(err)}`;
    document.body.dataset.wbReady = "error";
    console.error(err);
  });
