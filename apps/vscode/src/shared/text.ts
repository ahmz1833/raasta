import { ChangeSet, Text } from "@codemirror/state";

/** Both sides exchange LF text; VS Code restores the file's own line endings when it applies an edit. */
export const toLf = (text: string): string => (text.includes("\r") ? text.replace(/\r\n?/g, "\n") : text);

export const textOf = (text: string): Text => Text.of(toLf(text).split("\n"));

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/** The smallest single replacement turning `a` into `b`, never cutting a surrogate pair. */
export function changeBetween(a: string, b: string): ChangeSet {
  if (a === b) return ChangeSet.empty(a.length);
  const max = Math.min(a.length, b.length);
  let from = 0;
  while (from < max && a.charCodeAt(from) === b.charCodeAt(from)) from++;
  if (from > 0 && isHigh(a.charCodeAt(from - 1))) from--;
  let endA = a.length;
  let endB = b.length;
  while (endA > from && endB > from && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
    endA--;
    endB--;
  }
  if (endA < a.length && isLow(a.charCodeAt(endA))) {
    endA++;
    endB++;
  }
  return ChangeSet.of({ from, to: endA, insert: textOf(b.slice(from, endB)) }, a.length);
}
