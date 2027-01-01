import { describe, expect, it } from "vitest";
import { align, pairSimilar, words } from "./diff-align.js";
import { createDiff, renderDiffToHtml, renderToHtml, type DiffOptions } from "./index.js";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

/** Rendered blocks without the diff's own elements, as one version of the document. */
function version(root: ParentNode, side: "old" | "new"): string {
  const copy = document.createElement("div");
  copy.append(...[...root.childNodes].map((n) => n.cloneNode(true)));
  const gone = side === "old" ? "added" : "removed";
  copy.querySelectorAll(`[data-rst-diff="${gone}"], [data-rst-diff-line="${gone}"], [data-rst-diff-label], .rst-diff-heads`).forEach((el) => {
    const parent = el.parentElement;
    el.remove();
    // The link or bold text around a removed word goes with it.
    for (let p = parent; p?.matches("a, code, strong, em") && !p.childNodes.length; ) {
      const next: HTMLElement | null = p.parentElement;
      p.remove();
      p = next;
    }
  });
  copy.querySelectorAll("[data-rst-diff-line], ins[data-rst-diff], del[data-rst-diff], span[data-rst-diff], .rst-diff-row, .rst-diff-cell").forEach((el) => el.replaceWith(...el.childNodes));
  // Neighbouring tokens of one color may become one element.
  for (const el of copy.querySelectorAll("pre code")) el.textContent = el.textContent;
  for (const el of copy.querySelectorAll("*")) for (const a of [...el.attributes]) if (/^data-(rst-diff|source)|^(dir|id|title)$/.test(a.name)) el.removeAttribute(a.name);
  return copy.innerHTML.replace(/>\s+</g, "><").replace(/<\/?(?:ul|ol|li|p|div|blockquote)[^>]*>/g, "|").replace(/\s*\|[\s|]*/g, "|");
}
const plain = (source: string) => version(parse(renderToHtml(source, OPTIONS)).querySelector(".rst-content")!, "new");
const OPTIONS: DiffOptions = { format: "md", locale: "en", target: "editor" };
const diff = (original: string, modified: string, options: DiffOptions = {}) =>
  parse(renderDiffToHtml({ original, modified }, { ...OPTIONS, ...options }));
const marks = (root: ParentNode, mark: string) => [...root.querySelectorAll(`[data-rst-diff="${mark}"]`)].map((el) => el.textContent);

/** Small, repeatable random numbers. */
function random(seed: number) {
  return (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >> 8) % n;
  };
}

describe("align", () => {
  it("finds a longest common subsequence", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const r = random(seed);
      const list = () => Array.from({ length: r(12) }, () => "abc"[r(3)]!);
      const [a, b] = [list(), list()];
      const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
      for (let i = a.length - 1; i >= 0; i--)
        for (let j = b.length - 1; j >= 0; j--)
          best[i]![j] = a[i] === b[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
      const pairs = align(a, b);
      expect(pairs.every(([i, j], n) => a[i] === b[j] && (!n || (i > pairs[n - 1]![0] && j > pairs[n - 1]![1])))).toBe(true);
      expect(pairs.length).toBe(best[0]![0]);
    }
  });

  it("keeps its matches when there are too many differences for one search", () => {
    const keys = (name: string) => Array.from({ length: 5000 }, (_, i) => (i % 2 ? `${name}${i}` : `same${i}`));
    expect(align(keys("a"), keys("b"))).toHaveLength(2500);
  });

  it("pairs long lists, also around added and removed items", () => {
    const pairs = (a: number[], b: number[]) => pairSimilar(a.length, b.length, (i, j) => (a[i] === b[j] ? 1 : 0));
    const list = Array.from({ length: 1000 }, (_, i) => i);
    const without = (from: number, to: number) => list.filter((i) => i < from || i >= to);
    expect(pairs(list, list)).toHaveLength(1000);
    expect(pairs(list, without(300, 330))).toHaveLength(970);
    expect(pairs(without(300, 330), list)).toHaveLength(970);
    expect(pairs([9000], [...Array.from({ length: 3000 }, () => 0), 9000])).toEqual([[0, 3000]]);
  });

  it("keeps half-spaces and diacritics inside words", () =>
    expect(words("می‌روم، کتابِ من")).toEqual(["می‌روم", "،", " ", "کتابِ", " ", "من"]));
});

describe("diff", () => {
  it("gives back both versions when its marks are taken away", () => {
    const blocks = [
      "# عنوان یک", "## Title two", "متن فارسی with English و `code` در میان", "A [link](a.md) and **bold *nested* text**.",
      "- one\n- دو\n  - nested\n- [x] done", "1. first\n2. second", "| a | ب |\n| - | - |\n| 1 | ۲ |", "| a | b | c |\n| - | - | - |\n| 1 | 2 | 3 |",
      "```js\nconst a = 1;\nrun(a);\n```", "> quote here\n>\n> more", "> [!TIP]\n> نکته", "Energy $e = mc^2$ here", "$$\nx\n$$", "---", "![alt](a.png) picture",
    ];
    const vocabulary = ["یک", "می‌شود", "new", "**bold**", "`x`", "، و", "[l](b.md)", "$y$"];
    for (let seed = 1; seed <= 150; seed++) {
      const r = random(seed);
      const old = Array.from({ length: 1 + r(7) }, () => blocks[r(blocks.length)]!);
      const next = old.flatMap((block) => {
        const action = r(6);
        if (action === 0) return [];
        if (action === 1) return [block, blocks[r(blocks.length)]!];
        if (action > 3 || /^(?:---|\$\$)/.test(block)) return [block];
        const at = [...block.matchAll(/ (?=[\p{L}])/gu)].map((m) => m.index);
        const i = at[r(at.length || 1)];
        return i === undefined ? [block] : [`${block.slice(0, i)} ${vocabulary[r(vocabulary.length)]}${block.slice(i)}`];
      });
      const [a, b] = [old.join("\n\n"), next.join("\n\n")];
      const unified = diff(a, b).querySelector(".rst-content")!;
      expect(version(unified, "new"), `seed ${seed}`).toBe(plain(b));
      expect(version(unified, "old"), `seed ${seed}, old`).toBe(plain(a));
      const cells = (n: number) => {
        const all = document.createElement("div");
        for (const row of diff(a, b, { layout: "split" }).querySelectorAll(".rst-diff-row")) all.append(...row.children[n]!.childNodes);
        return all;
      };
      expect(version(cells(0), "old"), `seed ${seed}, before`).toBe(plain(a));
      expect(version(cells(1), "new"), `seed ${seed}, after`).toBe(plain(b));
    }
  });

  it("marks whole words and isolates only the removed ones", () => {
    const el = diff("نسخهٔ قدیمی the output files", "نسخهٔ جدید the compiled files");
    expect(marks(el, "removed")).toEqual(["قدیمی", "output"]);
    expect(marks(el, "added")).toEqual(["جدید", "compiled"]);
    expect([...el.querySelectorAll("del")].map((d) => d.dir)).toEqual(["rtl", "ltr"]);
    expect(el.querySelector("ins[dir]")).toBeNull();
  });

  it("marks an added or removed word from its first letter", () => {
    expect(marks(diff("one two", "one new two"), "added")).toEqual(["new "]);
    expect(marks(diff("یک دو سه", "یک سه"), "removed")).toEqual(["دو "]);
  });

  it("names changes that are hard to see", () => {
    expect(diff("بررسی می شوند.", "بررسی می‌شوند.").querySelector("[data-rst-diff-label]")!.textContent).toBe("half-space changed");
    const note = (a: string, b: string) => diff(a, b).querySelector("[data-rst-diff='format']")!.getAttribute("data-rst-diff-note")!.replace(/[\u2068\u2069]/g, "");
    expect(note("very important text", "very **important** text")).toBe("Plain text → Bold");
    expect(note("see [this](a.md)", "see [this](b.md)")).toBe("a.md → b.md");
    expect(note("- [ ] task", "- [x] task")).toBe("Not done → Done");
    expect(diff("## Title", "### Title").querySelector("h3")!.textContent!.replace(/[\u2068\u2069]/g, "")).toBe("TitleHeading 2 → Heading 3");
  });

  it("keeps the arrow between Latin names in Persian from old to new", () => {
    const el = diff("[متن](old.md)", "[متن](new.md)", { locale: "fa" }).querySelector("[data-rst-diff='format']")!;
    expect(el.getAttribute("data-rst-diff-note")).toBe("\u200f\u2068old.md\u2069 ← \u2068new.md\u2069");
  });

  it("marks words in any number of changed blocks", () => {
    const text = (word: string, wrap: (line: string) => string, join: string) => Array.from({ length: 150 }, (_, i) => wrap(`item ${i} has the ${word} letter`)).join(join);
    for (const [wrap, join] of [[(l: string) => l, "\n\n"], [(l: string) => `- ${l}`, "\n"]] as const)
      expect(marks(diff(text("ي", wrap, join), text("ی", wrap, join)), "removed")).toEqual(Array(150).fill("ي"));
    const code = (word: string) => `\`\`\`\n${text(word, (l) => l, "\n")}\n\`\`\``;
    expect(marks(diff(code("ي"), code("ی")), "removed")).toEqual(Array(150).fill("ي"));
  });

  it("has every id once when side by side", () => {
    const ids = [...diff("# One\n\nA[^1]\n\n[^1]: note", "# One\n\nB[^1]\n\n[^1]: note", { layout: "split" }).querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marks the changed words of a code line", () => {
    const el = diff("```js\nconst a = 1;\nrun(a);\n```", "```js\nconst a = 2;\nrun(a);\n```");
    expect([...el.querySelectorAll("[data-rst-diff-line]")].map((l) => l.getAttribute("data-rst-diff-line"))).toEqual(["removed", "added", "same"]);
    expect([marks(el, "removed"), marks(el, "added")]).toEqual([["1"], ["2"]]);
  });

  it("shows a paragraph that changes direction as two", () => {
    const el = diff("The most important word is سلام", "در این متن فارسی مهم‌ترین کلمه، یعنی word, is سلام");
    expect(marks(el, "removed")).toEqual(["The most important word is سلام"]);
    expect([...el.querySelectorAll("p")].map((p) => p.dir)).toEqual(["ltr", "rtl"]);
  });

  it("does not let a document fake a mark", () => {
    const el = diff("a", 'a\n\n<span data-rst-diff="removed" class="x">b</span>');
    expect(marks(el, "removed")).toEqual([]);
  });
});

describe("createDiff", () => {
  const long = Array.from({ length: 9 }, (_, i) => `Paragraph ${i}`);
  const mount = (original: string, modified: string, options: DiffOptions = {}) => {
    const view = createDiff(document.createElement("div"), { ...OPTIONS, ...options });
    view.update({ original, modified });
    return view;
  };

  it("folds unchanged blocks, and an opened fold stays open", () => {
    const text = [...long, "old end"].join("\n\n");
    const view = mount(text, text.replace("old", "new"), { context: 2 });
    expect(view.dom.querySelectorAll(".rst-diff-row")).toHaveLength(3);
    const fold = view.dom.querySelector<HTMLElement>(".rst-diff-fold")!;
    expect(fold.textContent).toBe("7 unchanged blocks");
    fold.click();
    expect(view.dom.querySelectorAll(".rst-diff-row")).toHaveLength(10);
    view.update({ original: text, modified: text.replace("old", "newer") });
    expect(view.dom.querySelector(".rst-diff-fold")).toBeNull();
  });

  it("keeps another collapsed section with matching leading text folded across layout switches, edits, and context changes", () => {
    const original = [
      "Change A old",
      "Context A1", "Same lead", "Block A2", "Block A3", "Context A2",
      "Change B old",
      "Context B1", "Same lead", "Block B2", "Block B3", "Context B2",
      "Change C old",
    ].join("\n\n");
    const modified = original
      .replace("Change A old", "Change A new")
      .replace("Change B old", "Change B new")
      .replace("Change C old", "Change C new");
    const view = mount(original, modified, { context: 1 });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(2);
    view.dom.querySelector<HTMLElement>(".rst-diff-fold")!.click();
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    view.setOptions({ layout: "split" });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    expect(view.dom.textContent).toContain("Block A2");
    expect(view.dom.textContent).not.toContain("Block B2");

    // Changing context keeps the manually opened section open and section B folded.
    view.setOptions({ context: 0 });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    expect(view.dom.textContent).toContain("Block A2");
    expect(view.dom.textContent).not.toContain("Block B2");

    // Editing section A's leading block does not cause section B to inherit section A's opened key.
    view.update({ original, modified: modified.replace("Same lead", "Edited lead") });
    expect(view.dom.textContent).not.toContain("Block B2");
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(2);

    // Identical full runs invalidate opened keys in both 1 -> 2 and 2 -> 1 transitions.
    const dupRun = Array.from({ length: 7 }, (_, i) => `Identical ${i}`).join("\n\n");
    const dupBase = ["Top old", dupRun, "Mid old", dupRun, "Bot old"].join("\n\n");
    const dupBothChanged = dupBase.replace("Top old", "Top new").replace("Mid old", "Mid new").replace("Bot old", "Bot new");
    const dupFirstSplit = dupBothChanged.replace("Identical 3", "Identical 3 edited");

    // 1 -> 2: open B while A is split, then revert A so both runs match; A must not inherit B's opened key.
    const dup12 = mount(dupBase, dupFirstSplit, { context: 2 });
    expect(dup12.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    dup12.dom.querySelector<HTMLElement>(".rst-diff-fold")!.click();
    expect(dup12.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(0);
    dup12.update({ original: dupBase, modified: dupBothChanged });
    expect(dup12.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(2);

    // 2 -> 1: open A while both runs match, then edit A; B must stay folded.
    const dup21 = mount(dupBase, dupBothChanged, { context: 2 });
    expect(dup21.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(2);
    dup21.dom.querySelector<HTMLElement>(".rst-diff-fold")!.click();
    expect(dup21.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    dup21.update({ original: dupBase, modified: dupFirstSplit });
    expect(dup21.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
  });

  it("supports configurable context, initial collapsed state, expand/collapse all, and preserves toolbar focus", () => {
    const original = [
      "First old",
      ...Array.from({ length: 8 }, (_, i) => `Middle ${i}`),
      "Last old",
    ].join("\n\n");
    const modified = original.replace("First old", "First new").replace("Last old", "Last new");

    // Starts expanded when collapsed: false, while still allowing Collapse all via toolbar or API.
    const host = document.createElement("div");
    document.body.append(host);
    const view = createDiff(host, { ...OPTIONS, context: 2, collapsed: false });
    view.update({ original, modified });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(0);
    const toggle = () => view.dom.querySelector<HTMLElement>(".rst-diff-fold-toggle");
    expect(toggle()!.textContent).toBe("Collapse all");

    toggle()!.click();
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    expect(view.dom.querySelector(".rst-diff-fold")!.textContent).toBe("4 unchanged blocks");
    expect(toggle()!.textContent).toBe("Expand all");

    // Updating context live changes the folded block count without reopening.
    view.setOptions({ context: 1 });
    expect(view.dom.querySelector(".rst-diff-fold")!.textContent).toBe("6 unchanged blocks");
    view.setOptions({ context: 0 });
    expect(view.dom.querySelector(".rst-diff-fold")!.textContent).toBe("8 unchanged blocks");

    // Expand all and Collapse all methods work directly and keep current change.
    expect(view.next()).toBe(1);
    view.expandAll();
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(0);
    expect(view.dom.querySelector(".rst-diff-count")!.textContent).toBe("Change 1 of 2");
    expect(toggle()!.textContent).toBe("Collapse all");
    view.collapseAll();
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    expect(toggle()!.textContent).toBe("Expand all");

    // Removing the fold toggle during a live context increase keeps focus on the active toolbar button.
    const onePage = view.dom.querySelector<HTMLButtonElement>('.rst-diff-layouts [data-action="layout-unified"]')!;
    onePage.focus();
    expect(document.activeElement).toBe(onePage);
    view.setOptions({ context: 4 });
    expect(toggle()).toBeNull();
    expect((document.activeElement as HTMLElement | null)?.dataset.action).toBe("layout-unified");

    // Toggling collapsed option live expands/collapses immediately; context: false hides toggle.
    view.setOptions({ context: 2, collapsed: false });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(0);
    view.setOptions({ collapsed: true });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(1);
    view.setOptions({ context: false });
    expect(view.dom.querySelectorAll(".rst-diff-fold")).toHaveLength(0);
    expect(toggle()).toBeNull();
    view.destroy();
    host.remove();
  });

  it("targets changed, added, removed, and replaced rows inside a table in both layouts", () => {
    const original = [
      "| Item | Status | Notes |",
      "| --- | --- | --- |",
      "| Row 1 | Same | Keep 1 |",
      "| Row 2 | Old | Keep 2 |",
      "| Row 3 | Same | Keep 3 |",
      "| Row 4 | Drop | Gone 4 |",
      "| Row 5 | Same | Keep 5 |",
      "| Row 6 | OldX | Alpha |",
      "| Row 7 | Same | Keep 7 |",
      "| Row 8 | Same | |",
    ].join("\n");
    const modified = [
      "| Item | Status | Notes |",
      "| --- | --- | --- |",
      "| Row 1 | Same | Keep 1 |",
      "| Row 2 | New | Keep 2 |",
      "| Row 3 | Same | Keep 3 |",
      "| Row 5 | Same | Keep 5 |",
      "| Completely | Different | Replacement |",
      "| Row 7 | Same | Keep 7 |",
      "| Row 7b | Added | Extra |",
      "| Row 8 | Same | Filled |",
    ].join("\n");

    for (const layout of ["unified", "split"] as const) {
      const view = mount(original, modified, { layout });
      expect(view.summary, layout).toEqual({ changes: 5, hidden: 0 });
      const activeText = () => [...view.dom.querySelectorAll("tr[data-current]")].map((tr) => tr.textContent).join(" | ");

      expect(view.previous(), layout).toBe(5);
      expect(activeText(), layout).toContain("Row 8");
      expect(view.next(), layout).toBe(1);
      expect(activeText(), layout).toContain("Row 2");
      expect(view.next(), layout).toBe(2);
      expect(activeText(), layout).toContain("Row 4");
      expect(view.next(), layout).toBe(3);
      expect(activeText(), layout).toContain("Row 6");
      expect(activeText(), layout).toContain("Completely");
      expect(view.next(), layout).toBe(4);
      expect(activeText(), layout).toContain("Row 7b");
      expect(view.next(), layout).toBe(5);
      expect(activeText(), layout).toContain("Row 8");
      expect(view.next(), layout).toBe(1);
      expect(view.previous(), layout).toBe(5);
      expect(activeText(), layout).toContain("Row 8");
    }

    const view = mount(original, modified, { layout: "unified" });
    expect([view.next(), view.next(), view.next()]).toEqual([1, 2, 3]);
    view.setOptions({ layout: "split" });
    expect(view.dom.querySelector(".rst-diff-count")!.textContent).toBe("Change 3 of 5");
    expect([...view.dom.querySelectorAll("tr[data-current]")].map((tr) => tr.textContent).join(" | ")).toContain("Row 6");

    // Table inside a blockquote, multiple HTML tbody sections, and header-only table gaining body rows.
    const quotedA = "> | A | B |\n> | - | - |\n> | r1 | old1 |\n> | r2 | same |\n> | r3 | old3 |";
    const quotedB = "> | A | B |\n> | - | - |\n> | r1 | new1 |\n> | r2 | same |\n> | r3 | new3 |";
    expect(mount(quotedA, quotedB).summary.changes).toBe(2);

    const multiA = "<table><tbody><tr><td>section alpha old</td></tr></tbody><tbody><tr><td>section beta old</td></tr></tbody></table>";
    const multiB = "<table><tbody><tr><td>section alpha new</td></tr></tbody><tbody><tr><td>section beta new</td></tr></tbody></table>";
    expect(mount(multiA, multiB).summary.changes).toBe(2);

    const headerOnly = "| A | B |\n| - | - |";
    const withBody = "| A | B |\n| - | - |\n| r1 | 1 |\n| r2 | 2 |";
    expect(mount(headerOnly, withBody).summary.changes).toBe(2);
    expect(mount(withBody, headerOnly).summary.changes).toBe(2);

    // Table footer (tfoot) changes are counted alongside tbody changes.
    const footA = "<table><tbody><tr><td>body row old</td></tr></tbody><tfoot><tr><td>total sum old</td></tr></tfoot></table>";
    const footB = "<table><tbody><tr><td>body row new</td></tr></tbody><tfoot><tr><td>total sum new</td></tr></tfoot></table>";
    expect(mount(footA, footB).summary.changes).toBe(2);

    // Nested tables preserve independent outer-cell changes and document order.
    const nestedA = [
      "<table><tbody>",
      "<tr><td>keep row 1</td><td>ok</td></tr>",
      "<tr><td>keep row 2</td><td>ok</td></tr>",
      "<tr><td>keep row 3</td><td>ok</td></tr>",
      "<tr><td>outer cell old</td><td><table><tbody><tr><td>inner cell old</td></tr></tbody></table></td></tr>",
      "<tr><td>tail row old</td><td>ok</td></tr>",
      "</tbody></table>",
    ].join("");
    const nestedB = nestedA
      .replace("outer cell old", "outer cell new")
      .replace("inner cell old", "inner cell new")
      .replace("tail row old", "tail row new");
    for (const layout of ["unified", "split"] as const) {
      const nestedView = mount(nestedA, nestedB, { layout });
      expect(nestedView.summary.changes, layout).toBe(3);
      expect(nestedView.next(), layout).toBe(1);
      expect(nestedView.dom.querySelector("tr[data-current]")!.textContent, layout).toContain("outer cell");
      expect(nestedView.next(), layout).toBe(2);
      expect(nestedView.dom.querySelector("tr[data-current]")!.textContent, layout).toContain("inner cell");
      expect(nestedView.next(), layout).toBe(3);
      expect(nestedView.dom.querySelector("tr[data-current]")!.textContent, layout).toContain("tail row");
    }

    // Adding or removing a nested row alone produces one stop in both unified and split layouts.
    const nestedAddA = "<table><tbody><tr><td>outer</td><td><table><tbody><tr><td>keep inner</td></tr></tbody></table></td></tr></tbody></table>";
    const nestedAddB = "<table><tbody><tr><td>outer</td><td><table><tbody><tr><td>keep inner</td></tr><tr><td>added inner</td></tr></tbody></table></td></tr></tbody></table>";
    for (const layout of ["unified", "split"] as const) {
      expect(mount(nestedAddA, nestedAddB, { layout }).summary.changes, `add:${layout}`).toBe(1);
      expect(mount(nestedAddB, nestedAddA, { layout }).summary.changes, `remove:${layout}`).toBe(1);
    }
  });

  it("shows clickable overview markers when scrollable and reflects theme on the root", () => {
    expect(diff("a", "b", { theme: "dark" }).querySelector(".rst-diff")!.getAttribute("data-theme")).toBe("dark");

    const view = createDiff(document.createElement("div"), { ...OPTIONS, theme: "light", context: false });
    Object.defineProperties(view.dom, {
      clientHeight: { value: 300, configurable: true },
      scrollHeight: { value: 1200, configurable: true },
    });
    view.update({
      original: "Removed block\n\nsame 1\n\nold word here",
      modified: "same 1\n\nnew word here\n\nAdded block",
    });
    expect(view.dom.dataset.theme).toBe("light");
    const overview = view.dom.querySelector<HTMLElement>(".rst-diff-overview")!;
    expect(overview.hidden).toBe(false);
    const markers = [...overview.querySelectorAll<HTMLElement>(".rst-diff-marker")];
    expect(markers.map((m) => m.dataset.status)).toEqual(["removed", "changed", "added"]);
    // Consecutive markers get distinct vertical offsets even when their DOM rects coincide.
    expect(new Set(markers.map((m) => m.style.top)).size).toBe(3);

    markers[2]!.click();
    expect(view.dom.querySelector(".rst-diff-count")!.textContent).toBe("Change 3 of 3");
    expect(markers[2]!.hasAttribute("data-current")).toBe(true);

    view.setOptions({ theme: "dark", overview: false });
    expect(view.dom.dataset.theme).toBe("dark");
    expect(overview.hidden).toBe(true);

    // Dense markers near the bottom of a very tall document separate backward without collapsing to one pixel.
    const bottomView = createDiff(document.createElement("div"), { ...OPTIONS, context: false });
    Object.defineProperties(bottomView.dom, {
      clientHeight: { value: 300, configurable: true },
      scrollHeight: { value: 30_000, configurable: true },
    });
    bottomView.dom.getBoundingClientRect = () =>
      ({ top: -29_950, height: 300, bottom: -29_650, left: 0, right: 100, width: 100, x: 0, y: -29_950, toJSON: () => ({}) });
    bottomView.update({
      original: "c1 old\n\nc2 old\n\nc3 old\n\nc4 old",
      modified: "c1 new\n\nc2 new\n\nc3 new\n\nc4 new",
    });
    const bottomTops = [...bottomView.dom.querySelectorAll<HTMLElement>(".rst-diff-marker")].map((m) => Number.parseInt(m.style.top, 10));
    expect(bottomTops).toEqual([290, 292, 294, 296]);
  });

  it("counts and visits changes, in a circle", () => {
    const view = mount("one two three\n\nsame\n\nremoved text", "one 2 three\n\nsame\n\ncompletely other");
    expect(view.summary).toEqual({ changes: 2, hidden: 0 });
    expect([view.next(), view.next(), view.next(), view.previous()]).toEqual([1, 2, 1, 2]);
  });

  it("keeps the reader's place when only the options change", () => {
    const view = mount("one two\n\nsame\n\nthree four", "one 2\n\nsame\n\nthree 4");
    view.next();
    view.next();
    view.setOptions({ theme: "dark" });
    expect(view.dom.querySelector(".rst-diff-count")!.textContent).toBe("Change 2 of 2");
    expect(view.dom.querySelectorAll(".rst-content [data-current]")).toHaveLength(1);
    view.setOptions({ layout: "split" });
    expect(view.previous()).toBe(1);
    view.update({ original: "a", modified: "b" });
    expect(view.dom.querySelector(".rst-diff-count")!.textContent).toBe("1 change");
  });

  it("has a bar that follows the reader", () => {
    const layouts: string[] = [];
    let source = 0;
    const view = mount("---\na: 1\n---\n\none two", "---\na: 2\n---\n\none 2", { onLayoutChange: (l) => layouts.push(l), onShowSource: () => source++ });
    const bar = view.dom.querySelector(".rst-diff-bar")!;
    expect(bar.querySelector(".rst-diff-count")!.textContent).toBe("1 change");
    view.next();
    expect(bar.querySelector(".rst-diff-count")!.textContent).toBe("Change 1 of 1");
    bar.querySelector<HTMLElement>("button.rst-diff-hidden")!.click();
    bar.querySelector<HTMLElement>(".rst-diff-layouts [aria-pressed='false']")!.click();
    expect([source, layouts, view.dom.dataset.layout]).toEqual([1, ["split"], "split"]);
    view.setOptions({ toolbar: false });
    expect(view.dom.querySelector<HTMLElement>(".rst-diff-bar")!.hidden).toBe(true);
  });

  it("reports changes that the page does not show", () => {
    const hidden = (a: string, b: string) => mount(a, b).summary;
    expect(hidden("---\na: 1\n---\n\ntext", "---\na: 2\n---\n\ntext")).toEqual({ changes: 0, hidden: 1 });
    expect(hidden("*text*", "_text_")).toEqual({ changes: 0, hidden: 1 });
    expect(hidden("a\n\nb", "a\n\n\nb")).toEqual({ changes: 0, hidden: 1 });
    expect(hidden("one <!-- x --> two", "one <!-- y --> 2")).toEqual({ changes: 1, hidden: 1 });
    expect(hidden("- one <!-- x -->\n- two", "- one <!-- y -->\n- 2")).toEqual({ changes: 1, hidden: 1 });
    expect(hidden("one <!-- x --> two", "one <!-- x --> 2")).toEqual({ changes: 1, hidden: 0 });
    expect(hidden("text", "text")).toEqual({ changes: 0, hidden: 0 });
  });
});
