import { createDiff, type DiffHandle } from "@raasta/renderer";
import type {
  DiffContent,
  DiffInitMessage,
  DiffMessage,
  DiffSource,
  DiffTexts,
  WebviewMessage,
} from "../shared/protocol.js";
import { toLf } from "../shared/text.js";
import { applyView, preparePage, renderOptions, scrollToAnchor } from "./document.js";
import { ScrollSync } from "./scroll-sync.js";
import { applySyntax, requestSyntax, watchTheme } from "./theme.js";

const vscode = acquireVsCodeApi<DiffSource>();
const post = (message: WebviewMessage) => vscode.postMessage(message);
const root = document.getElementById("root")!;

let diff: DiffHandle | null = null;
let justified = false;
/** Set when another page shows the other half. */
let sync: ScrollSync | null = null;
let lastCollapseUnchanged = true;
const notice = document.createElement("p");
notice.className = "raasta-notice";
notice.setAttribute("role", "status");

/* A large document takes long to compare, so it is not compared again for every key. */
let waiting: DiffTexts | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let cost = 0;

function show({ original, modified }: DiffTexts): void {
  const start = performance.now();
  diff!.update({ original: toLf(original), modified: toLf(modified) });
  cost = performance.now() - start;
}

function update(texts: DiffTexts): void {
  waiting = texts;
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      if (waiting) show(waiting);
      waiting = null;
    },
    Math.min(cost * 2, 1500),
  );
}

function setContent(content: DiffContent): void {
  const problem = content.type === "problem";
  diff!.dom.hidden = problem;
  notice.hidden = !problem;
  notice.textContent = problem ? content.text : "";
  if (!problem) return update(content);
  clearTimeout(timer);
  waiting = null;
}

function start(init: DiffInitMessage): void {
  // VS Code restores a half by itself, and gives this state to the page that it replaces.
  if (init.side) root.dataset.side = init.side;
  else vscode.setState(init.source);
  preparePage(root, "raasta-diff", init, (href) =>
    href.startsWith("#") ? scrollToAnchor(diff!.dom, href) : post({ type: "openLink", href }),
  );
  justified = init.view.justifyParagraphs;
  lastCollapseUnchanged = init.context.collapseUnchanged;
  const created = createDiff(root, {
    ...renderOptions(init),
    layout: init.layout,
    // A fold opened in one half would leave the other half behind.
    ...(init.side ? { context: false } : { context: init.context.context, collapsed: init.context.collapseUnchanged }),
    onLayoutChange: (layout) => post({ type: "layout", layout }),
    onShowSource: () => post({ type: "showSource" }),
  });
  diff = created;
  if (init.side) sync = new ScrollSync(created.dom, (position) => post({ type: "scroll", position }));
  watchTheme(root, post, (theme) => {
    root.style.colorScheme = theme;
    created.setOptions({ theme });
  });
  root.append(notice);
  setContent(init.content);
  if (document.hasFocus()) created.dom.focus();
}

window.addEventListener("message", ({ data }: MessageEvent<DiffMessage>) => {
  if (data.type === "syntax") return applySyntax(data);
  if (data.type === "init") return diff ? undefined : start(data);
  if (!diff) return;
  switch (data.type) {
    case "texts":
    case "problem":
      return setContent(data);
    case "locale":
      root.lang = data.locale;
      return diff.setOptions({ locale: data.locale });
    case "view":
      applyView(root, data.view);
      if (data.view.justifyParagraphs !== justified) {
        justified = data.view.justifyParagraphs;
        diff.setOptions({ justifyParagraphs: justified });
      }
      return;
    case "scroll":
      return sync?.scrollTo(data.position);
    case "layout":
      return diff.dom.dataset.layout === data.layout ? undefined : diff.setOptions({ layout: data.layout });
    case "diffContext": {
      const changed = data.collapseUnchanged !== lastCollapseUnchanged;
      lastCollapseUnchanged = data.collapseUnchanged;
      return diff.setOptions({
        context: data.context,
        ...(changed && { collapsed: data.collapseUnchanged }),
      });
    }
    case "foldAll":
      return data.action === "expand" ? diff.expandAll() : diff.collapseAll();
  }
});

window.addEventListener("focus", (e) => {
  if (e.target === window && document.activeElement === document.body) diff?.dom.focus();
});

// The same keys as in VS Code's text diff.
document.addEventListener("keydown", (e) => {
  if (e.key !== "F5" || !e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.shiftKey) diff?.previous();
  else diff?.next();
});

requestSyntax(post);
post({ type: "ready" });
