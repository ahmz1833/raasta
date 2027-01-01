import type { Element, ElementContent, Root as HastRoot } from "hast";
import type { Nodes, Root } from "mdast";
import { languageDirection } from "@raasta/core";
import { toHtml } from "hast-util-to-html";
import { align } from "./diff-align.js";
import { TreeDiff, withoutIds, type DiffRow } from "./diff.js";
import { wrapAttachedSymbols } from "./bidi.js";
import { destroyMounted, hastToFragment, hydrate, type MountedComponent } from "./dom.js";
import { resolveRenderContext, type RenderContext, type RenderOptions } from "./options.js";
import { buildHast, newState, parseInput, wrap, type BuildState } from "./render.js";

export interface DiffInput {
  original: string;
  modified: string;
}

export interface DiffOptions extends RenderOptions {
  /** One text with both versions, or the two versions side by side. Default `unified`. */
  layout?: "unified" | "split";
  /** Unchanged blocks to keep around each change. The rest is folded. `false` shows everything. Default 2. */
  context?: number | false;
  /** Whether unchanged sections start collapsed when `context` is not `false`. Default true. */
  collapsed?: boolean;
  /** A bar with the number of changes, buttons to visit them and a layout switch. Default true. */
  toolbar?: boolean;
  /** The reader chose a layout in the toolbar. */
  onLayoutChange?(layout: "unified" | "split"): void;
  /** Show the source. With it, the notice about changes that the page does not show becomes a button. */
  onShowSource?(): void;
}

export interface DiffSummary {
  /** Changed places that `next()` and `previous()` visit. */
  changes: number;
  /** Changes in the source that the rendered text does not show, such as front matter. */
  hidden: number;
}

export interface DiffHandle {
  readonly dom: HTMLElement;
  readonly summary: DiffSummary;
  update(input: DiffInput): void;
  setOptions(options: DiffOptions): void;
  /** Scroll to the next change and return its number, starting at 1, or 0 when there is none. */
  next(): number;
  previous(): number;
  /** Expand all collapsed unchanged sections. */
  expandAll(): void;
  /** Collapse all unchanged sections outside the configured context. */
  collapseAll(): void;
  destroy(): void;
}

interface Comparison {
  diff: TreeDiff;
  rows: DiffRow[];
  state: BuildState;
  hidden: number;
}

function compare({ original, modified }: DiffInput, ctx: RenderContext, mode: "html" | "dom"): Comparison {
  // Both versions share the state, so that one pass can fill in the formulas and components of either.
  const state = newState(ctx);
  const trees = [parseInput(original, ctx), parseInput(modified, ctx)] as const;
  const [a, b] = trees.map((tree) => buildHast(tree, ctx, mode, ctx.dir, state).tree) as [HastRoot, HastRoot];
  const diff = new TreeDiff({
    locale: ctx.locale,
    messages: ctx.messages,
    resolve(placeholder) {
      const index = Number(placeholder.slice(placeholder.indexOf(":") + 1));
      const entry = state.entries[index];
      return JSON.stringify(entry?.kind === "component" ? [entry.spec.name, entry.props] : (entry ?? state.imageSources[index]));
    },
  });
  const rows = diff.rows(a, b);
  return { diff, rows, state, hidden: hiddenChanges({ original, modified }, trees, rows) };
}

const UNSEEN = new Set(["yaml", "toml", "definition", "html"]);

function hiddenChanges({ original, modified }: DiffInput, trees: readonly [Root, Root], rows: DiffRow[]): number {
  if (original === modified) return 0;
  const [a, b] = [original.split("\n"), modified.split("\n")];
  const slice = (lines: string[], el: Element) =>
    lines.slice(Number(el.properties.dataSourceLine) - 1, Number(el.properties.dataSourceEndLine)).join("\n");
  let hidden = rows.filter((row) => {
    if (row.status !== "same" || row.old!.properties.dataSourceLine == null) return false;
    return slice(a, row.old!) !== slice(b, row.new!);
  }).length;
  const unseen = (nodes: Nodes[], source: string) =>
    nodes
      .filter((node) => UNSEEN.has(node.type) && (node.type !== "html" || /^<!--/.test(node.value)))
      .map((node) => source.slice(node.position?.start.offset, node.position?.end.offset));
  const count = (x: string[], y: string[]) => Math.max(x.length, y.length) - align(x, y).length;
  hidden += count(unseen(trees[0].children, original), unseen(trees[1].children, modified));
  // A block that changed visibly can also hold a changed comment.
  const [blocksA, blocksB] = [blocksByLine(trees[0]), blocksByLine(trees[1])];
  for (const row of rows) {
    if (row.status !== "changed") continue;
    const inside = (blocks: Map<number, Nodes>, el: Element, source: string) => {
      const block = blocks.get(Number(el.properties.dataSourceLine));
      return block ? unseen(descendants(block), source) : [];
    };
    hidden += count(inside(blocksA, row.old!, original), inside(blocksB, row.new!, modified));
  }
  return hidden || rows.some((row) => row.status !== "same") ? hidden : 1;
}

const blocksByLine = (tree: Root) => new Map<number, Nodes>(tree.children.map((node) => [node.position?.start.line ?? 0, node]));

const descendants = (node: Nodes): Nodes[] => ("children" in node ? node.children.flatMap((child) => [child, ...descendants(child)]) : []);

const box = (className: string, children: ElementContent[], properties: Element["properties"] = {}): Element => ({
  type: "element",
  tagName: "div",
  properties: { className: [className], ...properties },
  children,
});

function rowTree({ diff }: Comparison, row: DiffRow, layout: "unified" | "split"): Element {
  const children =
    layout === "unified"
      ? diff.render(row, "unified")
      : (["old", "new"] as const).map((side) => {
          const blocks = diff.render(row, side);
          // Both columns with the same ids would send the links of one to the other.
          return box("rst-diff-cell", side === "old" ? blocks.map(withoutIds) : blocks);
        });
  return box("rst-diff-row", children, { dataStatus: row.status });
}

const heads = (ctx: RenderContext) =>
  box("rst-diff-heads", (["before", "after"] as const).map((key) => box("rst-diff-head", [{ type: "text", value: ctx.messages[`diff.${key}`]! }])));

function contextOf(options: DiffOptions): DiffOptions {
  return { target: "editor", ...options, sourceLines: true, wrapper: true };
}

/** The changes between two documents as HTML, for pages without scripts. Nothing is folded. */
export function renderDiffToHtml(input: DiffInput, options: DiffOptions = {}): string {
  const ctx = resolveRenderContext(contextOf(options));
  const layout = options.layout ?? "unified";
  const result = compare(input, ctx, "html");
  const rows = result.rows.map((row) => rowTree(result, row, layout));
  const tree = wrap({ type: "root", children: layout === "split" ? [heads(ctx), ...rows] : rows }, ctx);
  wrapAttachedSymbols(tree);
  return toHtml(box("rst-diff", tree.children as ElementContent[], { dataLayout: layout }));
}

/** A read-only view of the changes between two documents. */
export function createDiff(container: HTMLElement, options: DiffOptions = {}): DiffHandle {
  const doc = container.ownerDocument;
  let opts = options;
  let ctx = resolveRenderContext(contextOf(opts));
  let input: DiffInput | null = null;
  let result: Comparison | null = null;
  let mounted: MountedComponent[] = [];
  let summary: DiffSummary = { changes: 0, hidden: 0 };
  let current = -1;
  /** Folds that the reader opened, which stay open while the document changes. */
  const opened = new Set<string>();
  let lastRunCounts = new Map<string, number>();
  let expandAllActive = opts.collapsed === false;
  let foldableCount = 0;
  let foldedCount = 0;

  const dom = doc.createElement("div");
  dom.className = "rst-diff";
  dom.tabIndex = 0;
  const content = doc.createElement("div");
  content.className = "rst-content";
  const bar = doc.createElement("div");
  bar.className = "rst-diff-bar";
  dom.append(bar, content);
  container.append(dom);

  const layout = () => opts.layout ?? "unified";
  const t = (key: string, count?: number) =>
    ctx.messages[key]!.replace("{count}", () => new Intl.NumberFormat(ctx.locale).format(count ?? 0));

  function button(text: string, label: string, onClick: () => void): HTMLButtonElement {
    const el = doc.createElement("button");
    el.type = "button";
    el.textContent = text;
    if (label) el.title = el.ariaLabel = label;
    el.addEventListener("click", onClick);
    return el;
  }

  function renderBar(): void {
    bar.hidden = opts.toolbar === false;
    if (bar.hidden) return;
    bar.lang = ctx.locale;
    bar.dir = languageDirection(ctx.locale, ctx.locale);
    const { changes, hidden } = summary;
    const count = doc.createElement("span");
    count.className = "rst-diff-count";
    count.setAttribute("role", "status");
    const total = t(changes === 1 ? "diff.oneChange" : "diff.changes", changes);
    const number = (n: number) => new Intl.NumberFormat(ctx.locale).format(n);
    count.textContent = current < 0 || !changes ? total : t("diff.position").replace("{index}", number(current + 1)).replace("{total}", number(changes));
    const parts: HTMLElement[] = [count];
    if (hidden) {
      const { onShowSource } = opts;
      const notice = onShowSource ? button(t("diff.hidden", hidden), "", () => onShowSource()) : doc.createElement("span");
      notice.textContent = t("diff.hidden", hidden);
      notice.className = "rst-diff-hidden";
      if (notice instanceof HTMLButtonElement) notice.dataset.action = "hidden";
      parts.push(notice);
    }
    const steps = doc.createElement("span");
    steps.className = "rst-diff-steps";
    const prevBtn = button("↑", t("diff.previous"), () => visit(-1));
    prevBtn.dataset.action = "previous";
    const nextBtn = button("↓", t("diff.next"), () => visit(1));
    nextBtn.dataset.action = "next";
    steps.append(prevBtn, nextBtn);
    for (const el of steps.children) (el as HTMLButtonElement).disabled = !changes;
    parts.push(steps);
    if (foldableCount > 0) {
      const expand = foldedCount > 0;
      const toggle = button(
        t(expand ? "diff.expandAll" : "diff.collapseAll"),
        t(expand ? "diff.expandAllLabel" : "diff.collapseAllLabel"),
        () => (expand ? expandAll() : collapseAll()),
      );
      toggle.className = "rst-diff-fold-toggle";
      toggle.dataset.action = "fold-toggle";
      parts.push(toggle);
    }
    const layouts = doc.createElement("span");
    layouts.className = "rst-diff-layouts";
    for (const name of ["unified", "split"] as const) {
      const el = button(t(`diff.${name}`), "", () => {
        if (layout() === name) return;
        opts = { ...opts, layout: name };
        render(true);
        bar.querySelector<HTMLElement>(".rst-diff-layouts [aria-pressed='true']")?.focus();
        opts.onLayoutChange?.(name);
      });
      el.ariaPressed = String(layout() === name);
      el.dataset.action = `layout-${name}`;
      layouts.append(el);
    }
    parts.push(layouts);
    // Keep the focus of a reader who steps through the changes with the keyboard.
    const focusedAction = (doc.activeElement as HTMLElement | null)?.closest<HTMLButtonElement>(".rst-diff-bar button")?.dataset.action;
    bar.replaceChildren(...parts);
    if (focusedAction) bar.querySelector<HTMLButtonElement>(`button[data-action="${focusedAction}"]`)?.focus();
  }

  function build(trees: Element[]): DocumentFragment {
    const fragment = hastToFragment({ type: "root", children: trees }, doc);
    for (const el of fragment.querySelectorAll<HTMLElement>("[data-rst-diff-note]")) el.title = el.dataset.rstDiffNote!;
    mounted.push(...hydrate(fragment, result!.state, doc));
    return fragment;
  }

  function resolvedContext(): number | false {
    if (opts.context === false) return false;
    return Math.max(0, Math.floor(typeof opts.context === "number" && Number.isFinite(opts.context) ? opts.context : 2));
  }

  function fold(rows: DiffRow[], foldKey: string): HTMLElement {
    const el = button(t("diff.unchanged", rows.length), "", () => {
      opened.add(foldKey);
      foldedCount = Math.max(0, foldedCount - 1);
      el.replaceWith(build(rows.map((row) => rowTree(result!, row, layout()))));
      renderBar();
    });
    el.className = "rst-diff-fold";
    return el;
  }

  function expandAll(): void {
    if (resolvedContext() === false || !foldableCount) return;
    expandAllActive = true;
    opened.clear();
    render(true);
  }

  function collapseAll(): void {
    if (resolvedContext() === false || !foldableCount) return;
    expandAllActive = false;
    opened.clear();
    render(true);
  }

  /** `stay` keeps the reader at the current change, for when the documents are the same as before. */
  function render(stay = false): void {
    if (!input) return;
    const top = dom.scrollTop;
    const prevCurrent = stay && current >= 0 ? stops()[current] : undefined;
    const anchorOffset = prevCurrent ? prevCurrent.getBoundingClientRect().top - dom.getBoundingClientRect().top : null;
    destroyMounted(mounted);
    mounted = [];
    dom.dataset.layout = layout();
    dom.setAttribute("aria-label", ctx.messages["diff.label"]!);
    content.dir = ctx.dir;
    if (ctx.lang) content.lang = ctx.lang;
    result = compare(input, ctx, "dom");
    const { rows, diff, hidden } = result;
    const runs: Array<{ start: number; end: number; fingerprint: string; occ: number }> = [];
    const runCounts = new Map<string, number>();
    for (let i = 0; i < rows.length; ) {
      let end = i;
      while (end < rows.length && rows[end]!.status === "same") end++;
      if (end > i) {
        const fingerprint = rows
          .slice(i, end)
          .map((row) => diff.key(row.new!))
          .join("\u0002");
        const occ = runCounts.get(fingerprint) ?? 0;
        runCounts.set(fingerprint, occ + 1);
        runs.push({ start: i, end, fingerprint, occ });
      }
      for (i = end; i < rows.length && rows[i]!.status !== "same"; i++);
    }
    if (!stay) {
      for (const key of [...opened]) {
        const sep = key.lastIndexOf("\u0000");
        const fp = sep >= 0 ? key.slice(0, sep) : key;
        const prevCount = lastRunCounts.get(fp) ?? 0;
        const nextCount = runCounts.get(fp) ?? 0;
        if (prevCount !== nextCount && (prevCount > 1 || nextCount > 1)) opened.delete(key);
      }
    }
    lastRunCounts = runCounts;
    const out = doc.createDocumentFragment();
    if (layout() === "split") out.append(build([heads(ctx)]));
    const context = resolvedContext();
    foldableCount = 0;
    foldedCount = 0;
    let runIdx = 0;
    for (let i = 0; i < rows.length; ) {
      let end = i;
      while (end < rows.length && rows[end]!.status === "same") end++;
      if (end > i) {
        const run = runs[runIdx++]!;
        const from = i ? i + Number(context) : 0;
        const to = end < rows.length ? end - Number(context) : end;
        const foldKey = `${run.fingerprint}\u0000${run.occ}`;
        // A fold that hides a single block saves no space.
        const foldable = context !== false && to - from > 1;
        if (foldable) foldableCount++;
        const folds = foldable && !expandAllActive && !opened.has(foldKey);
        const show = (a: number, b: number) => b > a && out.append(build(rows.slice(a, b).map((row) => rowTree(result!, row, layout()))));
        if (folds) {
          foldedCount++;
          show(i, from);
          out.append(fold(rows.slice(from, to), foldKey));
          show(to, end);
        } else show(i, end);
      }
      for (i = end; i < rows.length && rows[i]!.status !== "same"; i++)
        out.append(build([rowTree(result!, rows[i]!, layout())]));
    }
    if (rows.every((row) => row.status === "same")) {
      const empty = doc.createElement("p");
      empty.className = "rst-diff-empty";
      empty.textContent = ctx.messages["diff.same"]!;
      out.prepend(empty);
    }
    content.replaceChildren(out);
    dom.scrollTop = top;
    const list = stops();
    if (!stay || current >= list.length) current = -1;
    const active = current >= 0 ? list[current] : undefined;
    active?.setAttribute("data-current", "");
    if (active && anchorOffset !== null && dom.scrollHeight > dom.clientHeight + 1) {
      const afterOffset = active.getBoundingClientRect().top - dom.getBoundingClientRect().top;
      const targetOffset = anchorOffset >= 0 && anchorOffset <= dom.clientHeight ? anchorOffset : dom.clientHeight / 4;
      dom.scrollTop += afterOffset - targetOffset;
    }
    summary = { changes: list.length, hidden };
    renderBar();
  }

  /** A removed block and the one that replaces it are one stop. */
  function stops(): HTMLElement[] {
    const status = (el: globalThis.Element | null) => (el as HTMLElement | null)?.dataset.status;
    return [...content.querySelectorAll<HTMLElement>(":scope > .rst-diff-row:not([data-status='same'])")].filter(
      (el) => !(status(el) === "added" && status(el.previousElementSibling) === "removed"),
    );
  }

  function visit(step: 1 | -1): number {
    const list = stops();
    if (!list.length) return 0;
    list[current]?.removeAttribute("data-current");
    current = current < 0 ? (step > 0 ? 0 : list.length - 1) : (current + step + list.length) % list.length;
    const el = list[current]!;
    el.setAttribute("data-current", "");
    const offset = el.getBoundingClientRect().top - dom.getBoundingClientRect().top;
    dom.scrollTop += offset - dom.clientHeight / 4;
    // Without a height of its own the view does not scroll, but the page around it may.
    const scrolls = dom.scrollHeight > dom.clientHeight + 1;
    el.scrollIntoView?.({ block: scrolls ? "nearest" : el.offsetHeight > doc.documentElement.clientHeight / 2 ? "start" : "center" });
    renderBar();
    return current + 1;
  }

  return {
    dom,
    get summary() {
      return summary;
    },
    update(next) {
      if (input?.original === next.original && input.modified === next.modified) return;
      input = { ...next };
      render();
    },
    setOptions(next) {
      opts = { ...opts, ...next };
      if ("collapsed" in next) {
        expandAllActive = opts.collapsed === false;
        opened.clear();
      }
      ctx = resolveRenderContext(contextOf(opts));
      render(true);
    },
    next: () => visit(1),
    previous: () => visit(-1),
    expandAll,
    collapseAll,
    destroy() {
      destroyMounted(mounted);
      dom.remove();
    },
  };
}
