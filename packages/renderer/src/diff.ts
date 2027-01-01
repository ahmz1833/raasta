import type { Element, ElementContent, Nodes, Root } from "hast";
import { detectDirection, languageDirection, type Locale, type Messages } from "@raasta/core";
import { align, pairSimilar, words } from "./diff-align.js";

/** `unified` shows both versions in one text, `old` and `new` show one of them with its own changes marked. */
export type DiffSide = "unified" | "old" | "new";
export type DiffStatus = "same" | "changed" | "removed" | "added";

export interface DiffRow {
  status: DiffStatus;
  old: Element | null;
  new: Element | null;
}

type Mark = "removed" | "added" | "format";

interface Token {
  key: string;
  text: string;
  /** Elements around the text, outermost first. */
  marks: Element[];
  /** A formula, image or line break, which has no words inside. */
  atom?: ElementContent;
}

/*
 * Marks are data attributes that the sanitizer removes from documents. A class would let a document
 * present its own text as an addition.
 */
const MARK = "dataRstDiff";
const NOTE = "dataRstDiffNote";
const STOP = "dataRstDiffStop";

const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "br", "cite", "code", "del", "dfn", "em", "i", "img", "input", "ins", "kbd", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "u", "var", "wbr"]);
const TEXT_BLOCK = /^(?:p|h[1-6]|dt|figcaption|caption|summary)$/;
const VOLATILE = new Set(["dataSourceLine", "dataSourceEndLine", "dataRstPh", "dataRstMermaidId", "dir", "position"]);

const isElement = (node: Nodes): node is Element => node.type === "element";
const classesOf = (el: Element) => (Array.isArray(el.properties.className) ? el.properties.className.map(String) : []);
const isInline = (node: Nodes) =>
  isElement(node) ? INLINE.has(node.tagName) && !classesOf(node).includes("rst-math-display") : node.type === "text";
const isBlank = (node: Nodes) => node.type === "text" && !node.value.trim();
const isOpaque = (el: Element) =>
  classesOf(el).some((c) => c === "rst-math" || c === "rst-mermaid" || c === "rst-component" || c === "rst-expression-block");

function textOf(node: Nodes): string {
  if (node.type === "text") return node.value;
  return "children" in node ? (node.children as Nodes[]).map(textOf).join("") : "";
}

export interface DiffContext {
  locale: Locale;
  messages: Messages;
  /** What a placeholder in the tree stands for, so that equal formulas and diagrams compare as equal. */
  resolve(placeholder: string): string;
}

export class TreeDiff {
  private readonly keys = new WeakMap<Nodes, string>();
  private readonly bags = new WeakMap<Nodes, Map<string, number>>();

  constructor(private readonly ctx: DiffContext) {}

  /** Identity of a node's rendered result. */
  key(node: Nodes): string {
    if (node.type === "text") return node.value;
    if (!("children" in node)) return "";
    let key = this.keys.get(node);
    if (key === undefined) {
      const own = isElement(node) ? this.shell(node) : "";
      key = `${own}[${(node.children as Nodes[]).filter((c) => !isBlank(c) || (isElement(node) && isInlineBox(node))).map((c) => this.key(c)).join("\u0001")}]`;
      this.keys.set(node, key);
    }
    return key;
  }

  /** Identity of an element without its children. */
  private shell(el: Element): string {
    const props = Object.entries(el.properties)
      .filter(([name, value]) => !VOLATILE.has(name) && value != null && value !== false)
      .map(([name, value]) => `${name}=${name === "dataRstSrc" ? this.ctx.resolve(String(value)) : String(value)}`)
      .sort();
    const placeholder = el.properties.dataRstPh ?? el.properties.dataRstMermaidId;
    if (placeholder != null) props.push(this.ctx.resolve(String(placeholder)));
    return `${el.tagName}{${props.join("\u0002")}}`;
  }

  private bag(node: Nodes): Map<string, number> {
    let bag = this.bags.get(node);
    if (!bag) {
      bag = new Map();
      for (const word of words(textOf(node))) if (/[\p{L}\p{N}]/u.test(word)) bag.set(word, (bag.get(word) ?? 0) + 1);
      this.bags.set(node, bag);
    }
    return bag;
  }

  /** Share of words that two nodes have in common, from 0 to 1. */
  private similarity(a: Nodes, b: Nodes): number {
    const [x, y] = [this.bag(a), this.bag(b)];
    let total = 0;
    let common = 0;
    for (const n of x.values()) total += n;
    for (const n of y.values()) total += n;
    for (const [word, n] of x) common += Math.min(n, y.get(word) ?? 0);
    return total ? (2 * common) / total : 0;
  }

  /** How well one element can be shown as a change of the other. 0 means not at all. */
  private score(a: Element, b: Element, alone: boolean): number {
    if (isOpaque(a) || isOpaque(b)) return 0;
    const bothText = TEXT_BLOCK.test(a.tagName) && TEXT_BLOCK.test(b.tagName);
    const bothLists = /^[uo]l$/.test(a.tagName) && /^[uo]l$/.test(b.tagName);
    if (a.tagName !== b.tagName && !bothText && !bothLists) return 0;
    if (a.tagName === "table" && columns(a) !== columns(b)) return 0;
    if (isInlineBox(a) && a.properties.dir !== b.properties.dir) return 0;
    if (a.tagName === "div" && classesOf(a)[0] !== classesOf(b)[0]) return 0;
    if (/^(?:thead|tbody|tfoot|colgroup)$/.test(a.tagName)) return 1;
    const similarity = this.similarity(a, b);
    // Rewritten text reads better as a whole old and a whole new block.
    const least = alone ? 0.25 : TEXT_BLOCK.test(a.tagName) ? 0.45 : 0.3;
    return similarity >= least ? similarity : 0;
  }

  /** Pairs of old and new children in document order. */
  private match(a: ElementContent[], b: ElementContent[]): Array<[ElementContent | null, ElementContent | null]> {
    const out: Array<[ElementContent | null, ElementContent | null]> = [];
    const gap = (fromA: number, toA: number, fromB: number, toB: number) => {
      const alone = toA - fromA === 1 && toB - fromB === 1;
      const pairs = pairSimilar(toA - fromA, toB - fromB, (i, j) => {
        const [x, y] = [a[fromA + i]!, b[fromB + j]!];
        return isElement(x) && isElement(y) ? this.score(x, y, alone) : 0;
      });
      let [i, j] = [fromA, fromB];
      for (const [x, y] of [...pairs, [toA - fromA, toB - fromB] as const]) {
        while (i < fromA + x) out.push([a[i++]!, null]);
        while (j < fromB + y) out.push([null, b[j++]!]);
        if (i < toA && j < toB) out.push([a[i++]!, b[j++]!]);
      }
    };
    let [i, j] = [0, 0];
    for (const [x, y] of align(a.map((n) => this.key(n)), b.map((n) => this.key(n)))) {
      gap(i, x, j, y);
      out.push([a[x]!, b[y]!]);
      [i, j] = [x + 1, y + 1];
    }
    gap(i, a.length, j, b.length);
    return out;
  }

  rows(a: Root, b: Root): DiffRow[] {
    const blocks = (tree: Root) => tree.children.filter((n) => !isBlank(n)).map(asBlock);
    return this.match(blocks(a), blocks(b)).map(([x, y]) => ({
      status: !x ? "added" : !y ? "removed" : this.key(x) === this.key(y) ? "same" : "changed",
      old: x as Element | null,
      new: y as Element | null,
    }));
  }

  render(row: DiffRow, side: DiffSide): Element[] {
    return this.pair(row.old, row.new, side, "0") as Element[];
  }

  private pair(a: ElementContent | null, b: ElementContent | null, side: DiffSide, path = "0"): ElementContent[] {
    if (!a) {
      if (!b || side === "old") return [];
      if (isElement(b) && (b.tagName === "thead" || b.tagName === "tbody" || b.tagName === "tfoot")) {
        return [{ ...b, properties: { ...b.properties }, children: this.tableRows([], b.children, side, path) }];
      }
      return [marked(b, "added")];
    }
    if (!b) {
      if (side === "new") return [];
      if (isElement(a) && (a.tagName === "thead" || a.tagName === "tbody" || a.tagName === "tfoot")) {
        return [{ ...a, properties: { ...a.properties }, children: this.tableRows(a.children, [], side, path) }];
      }
      return [marked(a, "removed")];
    }
    if (this.key(a) === this.key(b) || !isElement(a) || !isElement(b)) return [side === "old" ? a : b];
    const base = side === "old" ? a : b;
    let children: ElementContent[];
    if (base.tagName === "pre") children = this.code(a, b, side);
    else if (base.tagName === "thead" || base.tagName === "tbody" || base.tagName === "tfoot")
      children = this.tableRows(a.children, b.children, side, path);
    else if (isInlineBox(a) && isInlineBox(b)) children = this.inline(a.children, b.children, side);
    else children = this.flow(a.children, b.children, side, path);
    const el: Element = { ...base, properties: { ...base.properties }, children };
    const [from, to] = [this.shell(a), this.shell(b)];
    if (from !== to) {
      const note = this.change(this.blockName(a), this.blockName(b));
      el.properties[MARK] = "format";
      if (isInlineBox(base)) el.children.push(label(note));
      else el.properties[NOTE] = note;
    } else if (isInlineBox(base) || base.tagName === "pre") el.properties[MARK] = "changed";
    return [el];
  }

  /** Children that mix text and blocks, as in a list item with a nested list. */
  private flow(a: ElementContent[], b: ElementContent[], side: DiffSide, path = "0"): ElementContent[] {
    return this.match(runs(a), runs(b)).flatMap(([x, y], index) =>
      this.pair(x, y, side, `${path}.${index}`).flatMap((node) => (isRun(node) ? unwrapRun(node as Element) : [node])),
    );
  }

  /** Table rows keep matching structural stop ids across unified and split views so navigation visits each changed row in order. */
  private tableRows(
    a: ElementContent[],
    b: ElementContent[],
    side: DiffSide,
    path: string,
  ): ElementContent[] {
    let groupIndex = -1;
    let prev: DiffStatus = "same";
    const out: ElementContent[] = [];
    for (const [index, [x, y]] of this.match(runs(a), runs(b)).entries()) {
      const status: DiffStatus = !x ? "added" : !y ? "removed" : this.key(x) === this.key(y) ? "same" : "changed";
      if (status !== "same" && !(status === "added" && prev === "removed")) groupIndex = index;
      prev = status;
      for (const node of this.pair(x, y, side, `${path}.${index}`)) {
        for (const item of isRun(node) ? unwrapRun(node as Element) : [node]) {
          if (status !== "same" && isElement(item) && item.tagName === "tr")
            out.push({ ...item, properties: { ...item.properties, [STOP]: `${path}.${groupIndex}` } });
          else out.push(item);
        }
      }
    }
    return out;
  }

  private code(a: Element, b: Element, side: DiffSide): ElementContent[] {
    const [codeA, codeB] = [a.children[0], b.children[0]];
    if (!codeA || !codeB || !isElement(codeA) || !isElement(codeB)) return (side === "old" ? a : b).children;
    const [x, y] = [lines(codeA.children), lines(codeB.children)];
    const out: ElementContent[] = [];
    const push = (line: ElementContent[], mark?: Mark) =>
      out.push({ type: "element", tagName: "span", properties: { dataRstDiffLine: mark ?? "same" }, children: line });
    let [i, j] = [0, 0];
    const text = (line: ElementContent[]) => line.map(textOf).join("");
    for (const [toA, toB] of [...align(x.map(text), y.map(text)), [x.length, y.length] as const]) {
      const [before, after] = [x.slice(i, toA), y.slice(j, toB)];
      const pairs = this.pairLines(before, after);
      if (side !== "new")
        before.forEach((line, n) => {
          const other = pairs.find(([k]) => k === n);
          push(other ? this.inline(line, after[other[1]]!, "old", false) : line, "removed");
        });
      if (side !== "old")
        after.forEach((line, n) => {
          const other = pairs.find(([, k]) => k === n);
          push(other ? this.inline(before[other[0]]!, line, "new", false) : line, "added");
        });
      if (toA < x.length && toB < y.length) push(side === "old" ? x[toA]! : y[toB]!);
      [i, j] = [toA + 1, toB + 1];
    }
    return [{ ...(side === "old" ? codeA : codeB), children: out }];
  }

  /** Lines that are edits of each other, whose changed words are worth pointing out. */
  private pairLines(a: ElementContent[][], b: ElementContent[][]): Array<[number, number]> {
    const wrap = (line: ElementContent[]): Element => ({ type: "element", tagName: "code", properties: {}, children: line });
    const [x, y] = [a.map(wrap), b.map(wrap)];
    return pairSimilar(x.length, y.length, (i, j) => {
      const similarity = this.similarity(x[i]!, y[j]!);
      return similarity >= 0.4 ? similarity : 0;
    });
  }

  /* ---------------------------------------------------------------- words */

  private tokens(nodes: ElementContent[]): Token[] {
    const out: Token[] = [];
    const walk = (node: ElementContent, marks: Element[]) => {
      if (node.type === "text") for (const text of words(node.value)) out.push({ key: text, text, marks });
      else if (isElement(node)) {
        if (isOpaque(node) || !node.children.length)
          // A task's checkbox stays the same box when it is ticked.
          out.push({ key: `\u0003${node.tagName === "input" ? "input" : this.key(node)}`, text: textOf(node), marks, atom: node });
        else for (const child of node.children) walk(child as ElementContent, [...marks, node]);
      }
    };
    for (const node of nodes) walk(node, []);
    return out;
  }

  private inline(a: ElementContent[], b: ElementContent[], side: DiffSide, explain = true): ElementContent[] {
    const [x, y] = [this.tokens(a), this.tokens(b)];
    const out = new InlineBuilder((el) => this.shell(el));
    let linkChanged = false;
    const endLink = () => {
      if (linkChanged) out.note(this.t("diff.address"));
      linkChanged = false;
    };
    for (const step of steps(x, y)) {
      if (step.type === "change") {
        if (![...step.old, ...step.new].some((t) => t.marks.some((el) => el.tagName === "a"))) endLink();
        const note = explain ? this.invisible(step.old, step.new) : null;
        if (side !== "new") for (const t of step.old) out.add(t, "removed");
        if (side !== "old") for (const t of step.new) out.add(t, "added");
        if (note) out.note(note);
        continue;
      }
      const [from, to] = [step.old, step.new];
      if (!to.marks.some((el) => el.tagName === "a")) endLink();
      linkChanged ||= explain && this.linkChanged(from, to);
      const names = [this.markNames(from), this.markNames(to)] as const;
      const same = !explain || names[0].join() === names[1].join();
      out.add(side === "old" ? from : to, same ? undefined : "format", same ? undefined : this.describeMarks(from, to));
    }
    endLink();
    return out.children;
  }

  /** A change that readers could not see, such as a half-space that became a space. */
  private invisible(a: Token[], b: Token[]): string | null {
    const text = (tokens: Token[]) => tokens.map((t) => (t.atom ? t.key : t.text)).join("");
    const [x, y] = [text(a), text(b)];
    const strip = (s: string) => s.replace(/[\s\u200b-\u200f\u061c\u2060-\u2069\ufeff]/g, "");
    if (strip(x) !== strip(y)) return null;
    const joiners = (s: string) => (s.match(/\u200c/g) ?? []).length;
    if (joiners(x) !== joiners(y)) return this.t("diff.halfSpace");
    return this.t("diff.space");
  }

  private markNames(token: Token): string[] {
    const names = token.marks.map((el) => this.shell(el));
    if (token.atom && isElement(token.atom)) names.push(this.shell(token.atom));
    return names;
  }

  private describeMarks(a: Token, b: Token): string {
    if (a.atom && isElement(a.atom) && a.atom.tagName === "input") {
      const state = (t: Token) => this.t((t.atom as Element).properties.checked ? "diff.done" : "diff.notDone");
      return this.change(state(a), state(b));
    }
    const href = (t: Token) => t.marks.find((el) => el.tagName === "a")?.properties.href;
    const [from, to] = [href(a), href(b)];
    if (from != null && to != null && from !== to) return this.change(String(from), String(to));
    const list = (t: Token) => t.marks.map((el) => this.inlineName(el)).join(" + ") || this.t("diff.plain");
    return this.change(list(a), list(b));
  }

  private linkChanged(a: Token, b: Token): boolean {
    const href = (t: Token) => t.marks.find((el) => el.tagName === "a")?.properties.href;
    return href(a) != null && href(b) != null && href(a) !== href(b);
  }

  private inlineName(el: Element): string {
    const key = `diff.${el.tagName}`;
    return key in this.ctx.messages ? this.t(key) : el.tagName;
  }

  private blockName(el: Element): string {
    const level = /^h([1-6])$/.exec(el.tagName)?.[1];
    if (level) return this.t("diff.heading").replace("{level}", new Intl.NumberFormat(this.ctx.locale).format(Number(level)));
    if (el.tagName === "p") return this.t("diff.paragraph");
    if (el.tagName === "ul" || el.tagName === "ol") return this.t(`diff.${el.tagName}`);
    const callout = el.properties.dataCallout;
    if (callout != null) return this.t(`callout.${String(callout)}`, String(callout));
    return this.t("diff.format");
  }

  private change(from: string, to: string): string {
    if (from === to) return this.t("diff.format");
    // Isolated, and with a base direction, so that the arrow always points from the old side to the new one.
    const base = languageDirection(this.ctx.locale, this.ctx.locale) === "rtl" ? "\u200f" : "";
    const isolate = (text: string) => `\u2068${text}\u2069`;
    return base + this.t("diff.change").replace("{from}", () => isolate(from)).replace("{to}", () => isolate(to));
  }

  private t(key: string, fallback = key): string {
    return this.ctx.messages[key as keyof Messages] ?? fallback;
  }
}

/* ------------------------------------------------------------------ helpers */

const RUN = "rst-run";
const isRun = (node: ElementContent) => isElement(node) && node.tagName === RUN;

/** Text directly inside a list item or cell, as one unit that can be compared. */
function runs(nodes: ElementContent[]): ElementContent[] {
  const out: ElementContent[] = [];
  for (const node of nodes) {
    const last = out.at(-1);
    if (isInline(node) && last && isRun(last)) (last as Element).children.push(node);
    else if (isBlank(node)) continue;
    else if (isInline(node)) out.push({ type: "element", tagName: RUN, properties: {}, children: [node] });
    else out.push(node);
  }
  return out;
}

function unwrapRun(run: Element): ElementContent[] {
  const mark = run.properties[MARK];
  if (mark == null) return run.children;
  return [{ ...run, tagName: "span" }];
}

function asBlock(node: Nodes): Element {
  return isElement(node) ? node : { type: "element", tagName: "p", properties: {}, children: [node as ElementContent] };
}

/** Whether an element holds only running text. */
function isInlineBox(el: Element): boolean {
  return el.tagName !== "pre" && el.children.length > 0 && el.children.every(isInline) && !isOpaque(el);
}

function columns(table: Element): number {
  const find = (node: Element): Element | undefined =>
    node.tagName === "tr" ? node : node.children.filter(isElement).map(find).find(Boolean);
  return find(table)?.children.filter(isElement).length ?? 0;
}

export function withoutIds(node: ElementContent): ElementContent {
  if (!isElement(node)) return node;
  const { id: _, ...properties } = node.properties;
  return { ...node, properties, children: node.children.map((c) => withoutIds(c as ElementContent)) };
}

function marked(node: ElementContent, mark: Mark): ElementContent {
  // The same id twice would send a link to the removed text.
  const el = mark === "removed" ? withoutIds(node) : node;
  if (!isElement(el)) return wrapInline([el], mark);
  if (isRun(el)) return wrapInline(el.children, mark);
  return { ...el, properties: { ...el.properties, [MARK]: mark } };
}

function wrapInline(children: ElementContent[], mark: Mark, note?: string): Element {
  const properties: Element["properties"] = { [MARK]: mark };
  if (note) Object.assign(properties, { [NOTE]: note });
  // Isolated, so that removed words cannot reorder the new text around them.
  if (mark === "removed") properties.dir = detectDirection(children.map(textOf).join("")) ?? undefined;
  return { type: "element", tagName: mark === "removed" ? "del" : mark === "added" ? "ins" : "span", properties, children };
}

const label = (text: string): Element => ({
  type: "element",
  tagName: "span",
  properties: { dataRstDiffLabel: "", dir: "auto" },
  children: [{ type: "text", value: text }],
});

function lines(nodes: ElementContent[]): ElementContent[][] {
  const out: ElementContent[][] = [[]];
  const walk = (node: ElementContent, wrap: (child: ElementContent) => ElementContent) => {
    if (isElement(node)) {
      for (const child of node.children) walk(child as ElementContent, (c) => wrap({ ...node, children: [c] }));
      return;
    }
    if (node.type !== "text") return;
    node.value.split("\n").forEach((value, i) => {
      if (i) {
        out.at(-1)!.push({ type: "text", value: "\n" });
        out.push([]);
      }
      if (value) out.at(-1)!.push(wrap({ type: "text", value }));
    });
  };
  for (const node of nodes) walk(node, (c) => c);
  if (!out.at(-1)!.length) out.pop();
  return out;
}

type Step = { type: "same"; old: Token; new: Token } | { type: "change"; old: Token[]; new: Token[] };

function steps(x: Token[], y: Token[]): Step[] {
  const out: Step[] = [];
  let [i, j] = [0, 0];
  for (const [toA, toB] of [...align(x.map((t) => t.key), y.map((t) => t.key)), [x.length, y.length] as const]) {
    if (i < toA || j < toB) out.push({ type: "change", old: x.slice(i, toA), new: y.slice(j, toB) });
    if (toA < x.length && toB < y.length) out.push({ type: "same", old: x[toA]!, new: y[toB]! });
    [i, j] = [toA + 1, toB + 1];
  }
  return joinChanges(startWithWords(out));
}

/** "one new two" is "one" + " new" or "one " + "new ". Always mark the second, which starts with the word. */
function startWithWords(list: Step[]): Step[] {
  const out = [...list];
  for (let i = 0; i < out.length - 1; i++) {
    const [step, next] = [out[i]!, out[i + 1]!];
    if (step.type !== "change" || next.type !== "same" || (step.old.length && step.new.length)) continue;
    const side = step.old.length ? "old" : "new";
    const first = step[side][0]!;
    if (first.atom || first.text.trim() || first.key !== next[side].key) continue;
    out[i] = { ...next, [side]: first };
    out[i + 1] = { ...step, [side]: [...step[side].slice(1), next[side]] };
    // The moved change must not move again.
    i++;
  }
  return out;
}

/** Two changes with only a space or comma between them read better as one. */
function joinChanges(list: Step[]): Step[] {
  const out: Step[] = [];
  let between: Array<Extract<Step, { type: "same" }>> = [];
  for (const step of list) {
    if (step.type === "same") {
      between.push(step);
      continue;
    }
    const last = out.at(-1);
    const small = between.every((s) => !s.old.atom && !/[\p{L}\p{N}]/u.test(s.old.text));
    // Joining needs words on both sides, or an unchanged space would look removed and added again.
    const replaces = (s: Step) => s.type === "change" && s.old.length > 0 && s.new.length > 0;
    if (last?.type === "change" && small && (replaces(last) || replaces(step))) {
      last.old.push(...between.map((s) => s.old), ...step.old);
      last.new.push(...between.map((s) => s.new), ...step.new);
    } else out.push(...between, step);
    between = [];
  }
  out.push(...between);
  return out;
}

/** Puts words back into their links, bold text and so on, with the marks innermost. */
class InlineBuilder {
  readonly children: ElementContent[] = [];
  private open: Array<{ shell: string; el: Element }> = [];
  private last: { into: ElementContent[]; mark: Mark | undefined; note: string | undefined; el: Element } | null = null;

  constructor(private readonly shell: (el: Element) => string) {}

  add(token: Token, mark?: Mark, note?: string): void {
    const shells = token.marks.map(this.shell);
    let depth = 0;
    while (depth < shells.length && this.open[depth]?.shell === shells[depth]) depth++;
    this.open.length = depth;
    let into = depth ? this.open[depth - 1]!.el.children as ElementContent[] : this.children;
    for (const source of token.marks.slice(depth)) {
      const el: Element = { ...source, properties: { ...source.properties }, children: [] };
      into.push(el);
      this.open.push({ shell: this.shell(source), el });
      into = el.children as ElementContent[];
    }
    const node = token.atom ? (mark === "removed" ? withoutIds(token.atom) : token.atom) : ({ type: "text", value: token.text } as const);
    if (!mark) {
      this.last = null;
      append(into, node);
      return;
    }
    if (this.last?.into === into && this.last.mark === mark && this.last.note === note && into.at(-1) === this.last.el) {
      append(this.last.el.children as ElementContent[], node);
      if (mark === "removed") this.last.el.properties.dir = detectDirection(textOf(this.last.el)) ?? undefined;
      return;
    }
    const el = wrapInline([{ ...node } as ElementContent], mark, note);
    into.push(el);
    this.last = { into, mark, note, el };
  }

  /** Say in words what the marks before this point cannot show. */
  note(text: string): void {
    this.open = [];
    this.last = null;
    this.children.push(label(text));
  }
}

function append(into: ElementContent[], node: ElementContent): void {
  const last = into.at(-1);
  if (node.type === "text" && last?.type === "text") into[into.length - 1] = { type: "text", value: last.value + node.value };
  else into.push(node);
}
