import { detectLineDirection, findLtrIslands, INVISIBLE_CHARS, strongDirection } from "@raasta/core";
import { h } from "./dom";
import { reducedMotion } from "./motion";

export type RunKind = "rtl" | "ltr" | "num" | "neutral" | "space" | "invisible";

export interface Run {
  text: string;
  kind: RunKind;
  /** Index into the island list when the run sits inside an LTR island. */
  island: number;
}

const DIGIT = /[0-9\u06f0-\u06f9\u0660-\u0669]/;

function classify(ch: string): RunKind {
  if (INVISIBLE_CHARS[ch]) return "invisible";
  if (/\s/.test(ch)) return "space";
  if (DIGIT.test(ch)) return "num";
  const d = strongDirection(ch.codePointAt(0)!);
  return d ?? "neutral";
}

/** Splits text into same-class runs, breaking at LTR-island boundaries. */
export function tokenize(text: string): Run[] {
  const islands = findLtrIslands(text);
  const islandAt = (i: number) => islands.findIndex((r) => i >= r.from && i < r.to);
  const runs: Run[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const kind = classify(ch);
    const island = islandAt(i);
    const prev = runs[runs.length - 1];
    if (prev && prev.kind === kind && prev.island === island && kind !== "invisible") prev.text += ch;
    else runs.push({ text: ch, kind, island });
    i += ch.length;
  }
  return runs;
}

const LABEL = (ch: string) => (INVISIBLE_CHARS[ch] ?? "").toUpperCase();

function runSpan(run: Run, i: number): HTMLSpanElement {
  const span = h("span", { class: "bx-run", "data-kind": run.kind, "data-i": i });
  span.textContent = run.text;
  if (run.kind === "invisible") span.dataset.label = LABEL(run.text);
  return span;
}

export interface BidiStageOptions {
  /** Wrap LTR islands in `<bdi dir="ltr">` and pick the base direction like Raasta does. */
  isolate: boolean;
  label?: string;
}

export type Order = "memory" | "screen";

/**
 * Two real layouts of the same runs — memory order (logical, one chip per run) and screen order
 * (laid out by the browser's own BiDi algorithm) — plus a FLIP animation that flies each run
 * from one to the other. Only transforms and opacity animate.
 */
export class BidiStage {
  readonly root: HTMLElement;
  private memory: HTMLElement;
  private screen: HTMLElement;
  private flight: HTMLElement;
  private runs: Run[] = [];
  private order: Order = "screen";
  private anims: Animation[] = [];
  private token = 0;

  constructor(private opts: BidiStageOptions) {
    this.memory = h("div", { class: "bx-layer bx-memory", dir: "ltr", "aria-hidden": "true" });
    this.screen = h("p", { class: "bx-layer bx-screen" });
    this.flight = h("div", { class: "bx-flight", "aria-hidden": "true" });
    this.root = h("div", { class: "bx-stage", "data-order": this.order, "data-isolate": String(opts.isolate) }, this.memory, this.screen, this.flight);
  }

  get current(): Order {
    return this.order;
  }

  set(text: string): void {
    this.cancel();
    this.runs = tokenize(text);
    this.memory.replaceChildren(
      ...this.runs.map((r, i) => {
        const chip = h("span", { class: "bx-chip", "data-kind": r.kind, "data-i": i });
        const txt = h("span", { class: "bx-chip-text", dir: r.kind === "rtl" ? "rtl" : "ltr" });
        txt.textContent = r.kind === "space" ? "␣" : r.kind === "invisible" ? LABEL(r.text) : r.text;
        chip.append(txt, h("span", { class: "bx-idx", text: String(i + 1) }));
        return chip;
      }),
    );
    this.screen.replaceChildren();
    if (this.opts.isolate) {
      this.screen.dir = detectLineDirection(text) ?? "rtl";
      let bdi: HTMLElement | null = null;
      let bdiIsland = -1;
      this.runs.forEach((r, i) => {
        const span = runSpan(r, i);
        if (r.island < 0) {
          bdi = null;
          this.screen.append(span);
          return;
        }
        if (!bdi || bdiIsland !== r.island) {
          bdi = h("bdi", { dir: "ltr", class: "bx-island" });
          bdiIsland = r.island;
          this.screen.append(bdi);
        }
        bdi.append(span);
      });
    } else {
      this.screen.dir = "auto";
      this.runs.forEach((r, i) => this.screen.append(runSpan(r, i)));
    }
  }

  private rects(layer: HTMLElement, sel: string): Map<number, DOMRect> {
    const out = new Map<number, DOMRect>();
    for (const el of layer.querySelectorAll<HTMLElement>(sel)) {
      const r = (el.querySelector(".bx-chip-text") ?? el).getClientRects()[0];
      if (r) out.set(Number(el.dataset.i), r);
    }
    return out;
  }

  private cancel(): void {
    this.token++;
    for (const a of this.anims) a.cancel();
    this.anims = [];
    this.flight.replaceChildren();
    this.root.classList.remove("is-flying");
  }

  /** Animates to `order`; resolves when the flight lands (immediately under reduced motion). */
  async show(order: Order, animate = true): Promise<void> {
    if (order === this.order && !this.root.classList.contains("is-flying")) return;
    this.cancel();
    const token = this.token;
    const from = this.order;
    this.order = order;
    if (!animate || reducedMotion() || !this.runs.length || !this.root.isConnected) {
      this.root.dataset.order = order;
      return;
    }
    const base = this.root.getBoundingClientRect();
    const fromRects = from === "memory" ? this.rects(this.memory, ".bx-chip") : this.rects(this.screen, ".bx-run");
    const toRects = order === "memory" ? this.rects(this.memory, ".bx-chip") : this.rects(this.screen, ".bx-run");
    this.root.classList.add("is-flying");
    this.root.dataset.order = order;
    const total = this.runs.length;
    this.runs.forEach((r, i) => {
      const a = fromRects.get(i);
      const b = toRects.get(i);
      if (!a || !b) return;
      const chip = h("span", { class: "bx-fly", "data-kind": r.kind, dir: r.kind === "rtl" ? "rtl" : "ltr" });
      chip.textContent = r.kind === "space" ? "\u00a0" : r.kind === "invisible" ? "" : r.text;
      this.flight.append(chip);
      const ax = a.left - base.left;
      const ay = a.top - base.top;
      const bx = b.left - base.left;
      const by = b.top - base.top;
      // Runs whose order flips take a higher arc, which makes the reordering legible.
      const lift = Math.min(26, 8 + Math.abs(bx - ax) * 0.06);
      const delay = (order === "screen" ? i : total - 1 - i) * Math.min(38, 480 / total);
      const anim = chip.animate(
        [
          { transform: `translate(${ax}px, ${ay}px)` },
          { transform: `translate(${(ax + bx) / 2}px, ${Math.min(ay, by) - lift}px)`, offset: 0.5 },
          { transform: `translate(${bx}px, ${by}px)` },
        ],
        { duration: 760, delay, easing: "cubic-bezier(.5,0,.2,1)", fill: "both" },
      );
      this.anims.push(anim);
    });
    await Promise.all(this.anims.map((a) => a.finished.catch(() => undefined)));
    if (token !== this.token) return;
    this.cancel();
  }
}
