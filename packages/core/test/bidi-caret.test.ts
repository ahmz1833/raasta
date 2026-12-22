import { describe, expect, it } from "vitest";
import {
  buildVisualCaretStops,
  caretStopAt,
  paragraphEdgeStop,
  findVisualCaretStopIndex,
  resolveBidiRuns,
  stepVisualCaret,
  type VisualCaretStop,
} from "../src/bidi-caret.js";

function walk(stops: VisualCaretStop[], startOffset: number, startAssoc: -1 | 0 | 1, delta: -1 | 1) {
  const start = caretStopAt(stops, startOffset, startAssoc)!;
  const visited: Array<{ offset: number; assoc: -1 | 1; flag: "left" | "right" | null }> = [
    { offset: start.offset, assoc: start.assoc, flag: start.boundaryFlag },
  ];
  let cur: VisualCaretStop | null = start;
  while ((cur = stepVisualCaret(stops, cur.offset, cur.assoc, delta, cur.level))) {
    visited.push({ offset: cur.offset, assoc: cur.assoc, flag: cur.boundaryFlag });
  }
  return visited;
}

describe("resolveBidiRuns", () => {
  it("orders embedded LTR runs visually left-to-right inside an RTL line", () => {
    const runs = resolveBidiRuns("سلامsaلام", "rtl");
    expect(runs.map((r) => [r.from, r.to, r.dir])).toEqual([
      [6, 9, "rtl"],
      [4, 6, "ltr"],
      [0, 4, "rtl"],
    ]);
  });

  it("orders embedded RTL runs visually left-to-right inside an LTR line", () => {
    const runs = resolveBidiRuns("salسلam", "ltr");
    expect(runs.map((r) => [r.from, r.to, r.dir])).toEqual([
      [0, 3, "ltr"],
      [3, 5, "rtl"],
      [5, 7, "ltr"],
    ]);
  });

  it("handles Persian and ASCII digits as LTR islands inside RTL prose", () => {
    const text = "عدد ۱۴۰۳ و 2024 پایان";
    const runs = resolveBidiRuns(text, "rtl");
    const slices = runs.map((r) => `${r.dir}:${text.slice(r.from, r.to)}`);
    expect(slices).toEqual(["rtl: پایان", "ltr:2024", "rtl: و ", "ltr:۱۴۰۳", "rtl:عدد "]);
  });

  it("isolates explicit LTR ranges so adjacent punctuation does not reorder into them", () => {
    const text = "متن (const x) پایان";
    const start = text.indexOf("const x");
    const runs = resolveBidiRuns(text, "rtl", [{ from: start, to: start + 7, dir: "ltr" }]);
    expect(runs.map((r) => [r.dir, text.slice(r.from, r.to)])).toEqual([
      ["rtl", ") پایان"],
      ["ltr", "const x"],
      ["rtl", "متن ("],
    ]);
  });

  it("keeps paired brackets around Persian text inside the RTL run", () => {
    const text = "عدد 2024 (پرانتز) پایان";
    const runs = resolveBidiRuns(text, "rtl");
    expect(runs.map((r) => [r.dir, text.slice(r.from, r.to)])).toEqual([
      ["rtl", " (پرانتز) پایان"],
      ["ltr", "2024"],
      ["rtl", "عدد "],
    ]);
  });

  it("handles RTL isolates inside LTR lines without double reversal", () => {
    const text = "A س b م C";
    const runs = resolveBidiRuns(text, "ltr", [{ from: 2, to: 7, dir: "rtl" }]);
    expect(runs.map((r) => [r.dir, text.slice(r.from, r.to)])).toEqual([
      ["ltr", "A "],
      ["rtl", " م"],
      ["ltr", "b"],
      ["rtl", "س "],
      ["ltr", " C"],
    ]);
  });
});

describe("buildVisualCaretStops", () => {
  it("matches the exact 2-stop boundary walk for سلامsaلام in both directions", () => {
    const text = "سلامsaلام";
    const stops = buildVisualCaretStops(text, resolveBidiRuns(text, "rtl"), "rtl");

    // Walk ArrowLeft from logical start (0, right edge) to logical end (9, left edge).
    const leftWalk = walk(stops, 0, 1, -1);
    expect(leftWalk).toEqual([
      { offset: 0, assoc: 1, flag: null },
      { offset: 1, assoc: -1, flag: null },
      { offset: 2, assoc: -1, flag: null },
      { offset: 3, assoc: -1, flag: null },
      // Seam a | م : right-attached to م (▶), then left-attached to a (◀)
      { offset: 4, assoc: -1, flag: "right" },
      { offset: 6, assoc: -1, flag: "left" },
      // Interior of sa
      { offset: 5, assoc: -1, flag: null },
      // Seam ل | s : right-attached to s (▶), then left-attached to ل (◀)
      { offset: 4, assoc: 1, flag: "right" },
      { offset: 6, assoc: 1, flag: "left" },
      // Remaining RTL run لام
      { offset: 7, assoc: -1, flag: null },
      { offset: 8, assoc: -1, flag: null },
      { offset: 9, assoc: -1, flag: null },
    ]);

    // Walk ArrowRight back from logical end (9) to logical start (0): exact reverse!
    const rightWalk = walk(stops, 9, -1, 1);
    expect(rightWalk).toEqual([...leftWalk].reverse());

    // Every stop has a unique (offset, assoc) key and no consecutive stops share an offset.
    const keys = new Set(stops.map((s) => `${s.offset}:${s.assoc}`));
    expect(keys.size).toBe(stops.length);
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i]!.offset).not.toBe(stops[i - 1]!.offset);
    }
  });

  it("matches the typing scenarios: English inside Persian and Persian inside English", () => {
    // 1. Typing 's' then 'a' inside سل|ام -> سلs|ام -> سلsa|ام (caret attached to last typed char: assoc = -1)
    for (const [text, offset] of [
      ["سلsام", 3],
      ["سلsaام", 4],
    ] as const) {
      const stops = buildVisualCaretStops(text, resolveBidiRuns(text, "rtl"), "rtl");
      const stop = caretStopAt(stops, offset, -1)!;
      expect(stop.offset).toBe(offset);
      expect(stop.assoc).toBe(-1);
      expect(stop.dir).toBe("ltr");
      expect(stop.boundaryFlag).toBe("left");
    }

    // 2. Typing 'س' then 'ل' inside sal|am -> salس|am -> salسل|am (caret attached to last typed char: assoc = -1)
    for (const [text, offset] of [
      ["salسam", 4],
      ["salسلam", 5],
    ] as const) {
      const stops = buildVisualCaretStops(text, resolveBidiRuns(text, "ltr"), "ltr");
      const stop = caretStopAt(stops, offset, -1)!;
      expect(stop.offset).toBe(offset);
      expect(stop.assoc).toBe(-1);
      expect(stop.dir).toBe("rtl");
      expect(stop.boundaryFlag).toBe("right");
    }
  });

  it("preserves ZWNJ grapheme clusters without splitting inside them", () => {
    const text = "Hi می‌خواهم ok";
    const stops = buildVisualCaretStops(text, resolveBidiRuns(text, "ltr"), "ltr");
    // 'ی' is at 4, ZWNJ is at 5, 'خ' is at 6 -> offset 5 must never be a stop.
    expect(stops.map((s) => s.offset)).not.toContain(5);
    expect(stops.map((s) => s.offset)).toContain(4);
    expect(stops.map((s) => s.offset)).toContain(6);
  });

  it("emits no boundary flags on pure RTL or pure LTR lines", () => {
    const rtlStops = buildVisualCaretStops("سلام دنیا", resolveBidiRuns("سلام دنیا", "rtl"), "rtl");
    expect(rtlStops.every((s) => s.boundaryFlag === null)).toBe(true);
    expect(rtlStops).toHaveLength(10);

    const ltrStops = buildVisualCaretStops("hello world", resolveBidiRuns("hello world", "ltr"), "ltr");
    expect(ltrStops.every((s) => s.boundaryFlag === null)).toBe(true);
    expect(ltrStops).toHaveLength(12);
  });

  describe("paragraph edges", () => {
    const stopsOf = (text: string, dir: "rtl" | "ltr") => buildVisualCaretStops(text, resolveBidiRuns(text, dir), dir);
    const key = (s: { offset: number; assoc: number; dir: string; boundaryFlag: string | null }) =>
      `${s.offset}${s.assoc < 0 ? "-" : "+"}${s.dir}${s.boundaryFlag ? `:${s.boundaryFlag}` : ""}`;

    it("adds a paragraph stop outside an opposite-direction run at the start or end", () => {
      // Visual order, left to right.
      expect(stopsOf("abسل", "rtl").map(key)).toEqual([
        "4-rtl",
        "3-rtl",
        "2+rtl:left",
        "0+ltr:right",
        "1-ltr",
        "2-ltr:left",
        "0-rtl:right",
      ]);
      expect(stopsOf("سلab", "rtl").map(key)).toEqual([
        "4+rtl:left",
        "2+ltr:right",
        "3-ltr",
        "4-ltr:left",
        "2-rtl:right",
        "1-rtl",
        "0+rtl",
      ]);
      expect(stopsOf("abسل", "ltr").map(key)).toEqual([
        "0+ltr",
        "1-ltr",
        "2-ltr:left",
        "4-rtl:right",
        "3-rtl",
        "2+rtl:left",
        "4+ltr:right",
      ]);
    });

    it("keeps (offset, assoc) unique, never repeats an offset and ends at the logical edges", () => {
      const texts = ["ab", "سل", "abسل", "سلab", "saسلsaسل", "سل12", "12 سل", "a س", "سل ab "];
      for (const text of texts)
        for (const dir of ["rtl", "ltr"] as const) {
          const stops = stopsOf(text, dir);
          expect(new Set(stops.map((s) => `${s.offset}:${s.assoc}`)).size, `${text} ${dir}`).toBe(stops.length);
          for (let i = 1; i < stops.length; i++) expect(stops[i]!.offset).not.toBe(stops[i - 1]!.offset);
          expect(paragraphEdgeStop(stops, dir, "start").offset, `${text} ${dir}`).toBe(0);
          expect(paragraphEdgeStop(stops, dir, "end").offset, `${text} ${dir}`).toBe(text.length);
        }
    });

    it("handles an isolate whose own reordering puts a base-direction run at the edge", () => {
      const text = "متن سلام x";
      const stops = buildVisualCaretStops(text, resolveBidiRuns(text, "rtl", [{ from: 4, to: 10 }]), "rtl");
      expect(paragraphEdgeStop(stops, "rtl", "end")).toMatchObject({ offset: text.length, assoc: 1, edge: "end" });
    });

    it("resolves an unspecified affinity at a line edge to the paragraph", () => {
      const stops = stopsOf("abسل", "rtl");
      expect(caretStopAt(stops, 0, 0)).toMatchObject({ edge: "start", dir: "rtl" });
      expect(caretStopAt(stops, 0, 1)).toMatchObject({ edge: null, dir: "ltr" });
    });
  });

  it("handles empty lines cleanly", () => {
    const stops = buildVisualCaretStops("", resolveBidiRuns("", "rtl"), "rtl");
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ offset: 0, dir: "rtl", boundaryFlag: null });
    expect(findVisualCaretStopIndex(stops, 0, -1)).toBe(0);
    expect(stepVisualCaret(stops, 0, 1, -1)).toBeNull();
    expect(stepVisualCaret(stops, 0, 1, 1)).toBeNull();
  });
});
