import { SNIPPETS, type SnippetId } from "../demo/snippets";
import { $, $$ } from "../lib/dom";
import { highlight } from "../lib/highlight";

export function initInstall(): void {
  const wrap = $("#code-tabs");
  const panel = $("#code-panel");
  const fileEl = $("#code-file");
  const bodyEl = $("#code-body");
  if (!wrap || !panel || !fileEl || !bodyEl) return;

  const tabs = $$<HTMLButtonElement>('[role="tab"]', wrap);

  const selectLive = (id: SnippetId, focusTab = false) => {
    const snip = SNIPPETS[id];
    if (!snip) return;
    for (const tab of tabs) {
      const on = tab.dataset.snippet === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) {
        panel.setAttribute("aria-labelledby", tab.id);
        if (focusTab) tab.focus();
      }
    }
    fileEl.textContent = snip.file;
    const code = $("#code-body");
    if (code) {
      code.style.animation = "none";
      void code.offsetWidth;
      code.style.animation = "";
      code.replaceChildren(highlight(snip.code, snip.lang));
    }
  };

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const id = tab.dataset.snippet as SnippetId | undefined;
      if (id) selectLive(id);
    });
    tab.addEventListener("keydown", (e) => {
      const idx = tabs.indexOf(tab);
      let next = -1;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (idx + 1) % tabs.length;
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;
      if (next >= 0) {
        e.preventDefault();
        selectLive(tabs[next]!.dataset.snippet as SnippetId, true);
      }
    });
  }

  selectLive("install");
}
