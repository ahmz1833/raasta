import { describe, expect, it } from "vitest";
import {
  buildVisualCaretStops,
  caretStopAt,
  paragraphEdgeStop,
  findVisualCaretStopIndex,
  resolveBidiRuns,
  stepVisualCaret,
  stepVisualRowCaret,
  stepVisualWord,
  type VisualCaretStop,
} from "../src/bidi-caret.js";
import { findAttachedSymbols } from "../src/bidi.js";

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

/** Text in the order it appears on the screen, before mirroring. */
function onScreen(text: string, dir: "rtl" | "ltr", attached = findAttachedSymbols(text, dir)): string {
  return resolveBidiRuns(text, dir, undefined, attached)
    .map((r) => (r.dir === "ltr" ? text.slice(r.from, r.to) : [...text.slice(r.from, r.to)].reverse().join("")))
    .join("");
}

describe("symbols attached to a word of the other direction", () => {
  it.each([
    ["سلام <div", "<div"],
    ["سلام div> خوب", "div>"],
    ["سلام *.divar.cloud", "*.divar.cloud"],
    ["زبان C++ و C# خوب", "C++"],
    ["زبان C++ و C# خوب", "C#"],
    ["گزینه --save را", "--save"],
    ["پوشه src/* و", "src/*"],
    ["زبان C++. بعد", "C++"],
    ['سلام <a class="x"> خوب', '<a class="x">'],
    ["سلام (<div) خوب", "<div"],
    ["npm install --save سلام", "npm install --save"],
    ["سلام و درود #123abc", "#123abc"],
  ])("%s keeps %s in reading order in Persian text", (text, word) => {
    expect(onScreen(text, "rtl")).toContain(word);
  });

  it("does the same for a Persian word in English text", () => {
    expect(onScreen("the #سلام tag", "ltr")).toBe("the مالس# tag");
    expect(onScreen("the سلام# tag", "ltr")).toBe("the #مالس tag");
  });

  it.each([
    "سلام (React) خوب",
    "سلام (React و Vue) خوب",
    "React(کتابخانه) و foo() خوب",
    "سلام «React» و [Vue] و React.",
    "با React، Vue: و Next! خوب؟",
    "سلام React/ویو و کتاب/React",
    "دو < سه و a < b",
    "hello (سلام) and سلام! سلام.",
  ])("leaves brackets, sentence punctuation and shared symbols alone: %s", (text) => {
    for (const dir of ["rtl", "ltr"] as const) expect(onScreen(text, dir)).toBe(onScreen(text, dir, []));
  });

  it("never changes the direction of brackets around them", () => {
    const parts = ["(", ")", "[", "]", "«", "»", " ", "<div", "C++", "*.a", "#سلام", "سلام", "React", "."];
    let seed = 7;
    for (let n = 0; n < 3000; n++) {
      let text = "";
      for (let i = 0; i < 7; i++) text += parts[(seed = (seed * 48271) % 2147483647) % parts.length];
      for (const dir of ["rtl", "ltr"] as const) {
        const levels = (attached: ReturnType<typeof findAttachedSymbols>) => {
          const runs = resolveBidiRuns(text, dir, undefined, attached);
          return [...text].map((c, i) =>
            /[()[\]«»]/.test(c) ? runs.find((r) => r.from <= i && i < r.to)!.dir : "",
          );
        };
        expect(levels(findAttachedSymbols(text, dir)), `${dir}: ${text}`).toEqual(levels([]));
      }
    }
  });
});

describe("stepVisualWord", () => {
  const walk = (text: string, dir: "rtl" | "ltr", delta: -1 | 1, isolates?: { from: number; to: number }[]) => {
    const line = { text, runs: resolveBidiRuns(text, dir, isolates), baseDir: dir };
    const stops = buildVisualCaretStops(text, line.runs, dir);
    let at = delta === 1 ? stops[0]! : stops[stops.length - 1]!;
    const seen = [at];
    for (let next; (next = stepVisualWord(line, at, delta)); at = next) seen.push(next);
    return { seen: seen.map((s) => s.offset), order: seen.map((s) => stops.findIndex((o) => o.offset === s.offset && o.assoc === s.assoc)), last: stops.length - 1 };
  };

  it("crosses one word at a time through a mixed line", () => {
    expect(walk("سلام دنیای React Native خوب", "rtl", -1).seen).toEqual([0, 4, 10, 17, 11, 27]);
    expect(walk("سلام دنیای React Native خوب", "rtl", 1).seen).toEqual([27, 24, 16, 23, 5, 0]);
    expect(walk("hello big سلام دنیا and", "ltr", 1).seen).toEqual([0, 5, 9, 15, 10, 23]);
  });

  it("treats a word with a half-space and an inline atom as one word each", () => {
    expect(walk("این می‌شود \ufffc خوب", "rtl", -1, [{ from: 11, to: 12 }]).seen).toEqual([0, 3, 10, 11, 16]);
  });

  it.each(["React Native یک کتابخانه", "سلام، «React» (۱۲۳) 3.5 abc", "hello سلام world", "سلامsalamسلام", " React ", ""])(
    "only ever moves one way and reaches both edges: %s",
    (text) => {
      for (const dir of ["rtl", "ltr"] as const)
        for (const delta of [-1, 1] as const) {
          const { order, last } = walk(text, dir, delta);
          order.forEach((o, i) => i && expect(Math.sign(o - order[i - 1]!)).toBe(delta));
          expect(order.at(-1)).toBe(delta === 1 ? last : 0);
        }
    },
  );
});

it("stepVisualWord with extend goes the same way and includes each run it has left", () => {
  const text = "سلام React Native خوب abc دنیا";
  const line = { text, runs: resolveBidiRuns(text, "rtl"), baseDir: "rtl" as const };
  const walk = (offset: number, assoc: -1 | 1, delta: -1 | 1, extend: boolean) => {
    const seen: number[] = [];
    for (let at = stepVisualWord(line, { offset, assoc }, delta, extend); at; at = stepVisualWord(line, at, delta, extend))
      seen.push(at.offset);
    return seen;
  };
  // Leaving "React Native" to the left is offset 5 or 17 at one spot; leaving "abc", 22 or 25.
  expect(walk(0, 1, -1, false)).toEqual([4, 11, 5, 21, 22, 30]);
  expect(walk(0, 1, -1, true)).toEqual([4, 11, 17, 21, 25, 30]);
  expect(walk(30, -1, 1, false)).toEqual([26, 25, 18, 10, 17, 0]);
  expect(walk(30, -1, 1, true)).toEqual([26, 22, 18, 10, 5, 0]);
});

it("stepVisualWord crosses each row of a wrapped line on its own", () => {
  const text = "سلام alpha beta gamma delta خوب";
  // Rows: "سلام alpha beta " and "gamma delta خوب".
  const line = {
    text,
    runs: resolveBidiRuns(text, "rtl"),
    baseDir: "rtl" as const,
    sameRow: (a: number, b: number) => a < 16 === b < 16,
  };
  const walk = (offset: number, assoc: -1 | 1, delta: -1 | 1) => {
    const seen: number[] = [];
    for (let at = stepVisualWord(line, { offset, assoc }, delta); at; at = stepVisualWord(line, at, delta))
      seen.push(at.offset);
    return seen;
  };
  expect(walk(0, 1, -1)).toEqual([4, 11, 5, 22, 16, 31]);
  expect(walk(text.length, -1, 1)).toEqual([28, 21, 27, 10, 15, 0]);
});

describe("stepVisualRowCaret", () => {
  const walk = (text: string, breaks: number[], delta: -1 | 1) => {
    const row = (i: number) => breaks.filter((b) => b <= i).length;
    const runs = resolveBidiRuns(text, "rtl");
    const line = { text, runs, baseDir: "rtl" as const, sameRow: (a: number, b: number) => row(a) === row(b) };
    const stops = buildVisualCaretStops(text, runs, "rtl");
    const seen: number[] = [];
    let at: VisualCaretStop | null = delta === 1 ? stops[0]! : stops.at(-1)!;
    for (; at && seen.length < 100; at = stepVisualRowCaret(line, at, delta)) seen.push(at.offset);
    return seen;
  };

  it("finishes a row before the next one, and stops once between two rows", () => {
    // Rows: "سل ab " and "cd خو".
    const path = [0, 1, 2, 3, 5, 4, 3, 8, 7, 6, 8, 9, 10, 11];
    expect(walk("سل ab cd خو", [6], -1)).toEqual(path);
    expect(walk("سل ab cd خو", [6], 1)).toEqual([...path].reverse());
  });

  it("keeps both places where the direction changes between two rows", () => {
    // Rows: "سل " and "ab خو".
    const path = [0, 1, 2, 3, 5, 4, 3, 5, 6, 7, 8];
    expect(walk("سل ab خو", [3], -1)).toEqual(path);
    expect(walk("سل ab خو", [3], 1)).toEqual([...path].reverse());
  });

  it("does not stop twice at one offset when leaving the end of a row, where End puts the caret", () => {
    const text = "ab cd سل";
    const line = { text, runs: resolveBidiRuns(text, "ltr"), baseDir: "ltr" as const, sameRow: (a: number, b: number) => a < 3 === b < 3 };
    const next = stepVisualRowCaret(line, { offset: 3, assoc: -1 }, 1)!;
    expect(next.offset).toBe(4);
    expect(stepVisualRowCaret(line, next, -1)!.offset).toBe(3);
    expect(stepVisualRowCaret(line, { offset: 3, assoc: -1 }, -1)!.offset).toBe(2);
  });
});

it("stepVisualWord stops at a one-letter word that ends a row", () => {
  const text = "hello world again a👋b سلام English end";
  const line = { text, runs: resolveBidiRuns(text, "ltr"), baseDir: "ltr" as const, sameRow: (a: number, b: number) => a < 19 === b < 19 };
  for (const extend of [false, true]) expect(stepVisualWord(line, { offset: 21, assoc: -1 }, -1, extend)!.offset).toBe(18);
});

it("stepVisualWord crosses a word at the end of a row from one side of it to the other", () => {
  const text = "سلام hello خوب";
  const line = { text, runs: resolveBidiRuns(text, "rtl"), baseDir: "rtl" as const, sameRow: (a: number, b: number) => a < 10 === b < 10 };
  expect(stepVisualWord(line, { offset: 5, assoc: -1 }, -1)).toMatchObject({ offset: 5, assoc: 1 });
});

it("stepVisualWord stops beside every word going back up through rows that end inside English text", () => {
  const walk = (text: string, rowEnd: number) => {
    const runs = resolveBidiRuns(text, "rtl");
    const sameRow = (a: number, b: number) => a < rowEnd === b < rowEnd;
    const seen: number[] = [];
    for (let at = buildVisualCaretStops(text, runs, "rtl")[0]!; seen.length < 20; ) {
      const next = stepVisualWord({ text, runs, baseDir: "rtl", sameRow }, at, 1);
      if (!next) break;
      seen.push((at = next).offset);
    }
    return seen;
  };
  // The right side of the first row's English text is also offset 10, on the Persian side.
  expect(walk("سلام دنیا hello a👋b cd خوب است", 17)).toEqual([28, 24, 20, 23, 15, 10, 5, 0]);
  expect(walk("سلام دنیا helloabcd خوب است", 14)).toEqual([24, 20, 19, 10, 5, 0]);
});

it("walks always reach the edge of a wrapped line, wherever its rows break", () => {
  const stuck: string[] = [];
  for (const [text, dir] of [
    ["سلام abcdefgh خوب", "rtl"],
    ["سل ab-cd ef، گل 12 x", "rtl"],
    ["abcd سلام", "rtl"],
    ["hi سلامدنیا ok (ab)", "ltr"],
    ["ab سل cd گل", "ltr"],
    ["ab سل12 34 c", "ltr"],
  ] as const) {
    const runs = resolveBidiRuns(text, dir);
    const stops = buildVisualCaretStops(text, runs, dir);
    // Every pair of row breaks, including rows that end inside a word.
    for (let x = 1; x < text.length; x++)
      for (let y = x; y < text.length; y++) {
        const row = (i: number) => (i < x ? 0 : i < y ? 1 : 2);
        const line = { text, runs, baseDir: dir, sameRow: (a: number, b: number) => row(a) === row(b) };
        for (const delta of [-1, 1] as const)
          for (const [kind, step] of [
            ["char", (at: VisualCaretStop) => stepVisualRowCaret(line, at.boundaryFlag ? at : { ...at, assoc: 1 }, delta)],
            ["word", (at: VisualCaretStop) => stepVisualWord(line, at, delta)],
            ["select", (at: VisualCaretStop) => stepVisualWord(line, at, delta, true)],
          ] as const) {
            let at = delta === 1 ? stops[0]! : stops.at(-1)!;
            const seen = new Set<string>();
            for (let next; (next = step(at)); ) {
              // As visual mode keeps it: a stop of the whole line.
              at = caretStopAt(stops, next.offset, next.assoc)!;
              const key = `${at.offset}/${at.assoc}`;
              if (seen.has(key)) break;
              seen.add(key);
            }
            if (at !== (delta === 1 ? stops.at(-1)! : stops[0]!)) stuck.push(`${kind} ${delta} ${x},${y} ${text}`);
          }
      }
  }
  expect(stuck).toEqual([]);
});

it("findAttachedSymbols stays fast on long runs of symbols", () => {
  const started = performance.now();
  for (const part of [".", "-", "<a", "a.", "1_", "<!", "#a "]) findAttachedSymbols(`سلام ${part.repeat(50_000)}`, "rtl");
  expect(performance.now() - started).toBeLessThan(2000);
});

it("stepVisualWord does not skip the word after a number that is broken between two rows", () => {
  const text = "a ب 1ت23456 سی z";
  const row = (i: number) => (i < 5 ? 0 : i < 10 ? 1 : 2);
  const line = { text, runs: resolveBidiRuns(text, "ltr"), baseDir: "ltr" as const, sameRow: (a: number, b: number) => row(a) === row(b) };
  const seen: number[] = [];
  for (let at = stepVisualWord(line, { offset: 0, assoc: 1 }, 1); at; at = stepVisualWord(line, at, 1)) seen.push(at.offset);
  expect(seen).toContain(12);
  expect(seen.at(-1)).toBe(text.length);
});
