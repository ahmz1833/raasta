/** Offset <-> line/column conversion with a lazily built line table (O(log n) lookups). */
export class LineIndex {
  private starts: number[] | null = null;

  constructor(readonly source: string) {}

  private table(): number[] {
    if (this.starts) return this.starts;
    const starts = [0];
    const s = this.source;
    for (let i = s.indexOf("\n"); i !== -1; i = s.indexOf("\n", i + 1)) starts.push(i + 1);
    this.starts = starts;
    return starts;
  }

  /** 1-based line and column of a 0-based offset. */
  lineCol(offset: number): { line: number; column: number } {
    const starts = this.table();
    const o = Math.max(0, Math.min(offset, this.source.length));
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= o) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: o - starts[lo]! + 1 };
  }

  /** 0-based offset of a 1-based line/column, clamped to the source. */
  offset(line: number, column: number): number {
    const starts = this.table();
    const l = Math.max(1, Math.min(line, starts.length));
    return Math.min(this.source.length, starts[l - 1]! + Math.max(0, column - 1));
  }
}
