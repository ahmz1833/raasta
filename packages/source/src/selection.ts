import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { blockPrefixLength, leadingDirMark, ZWNJ, type CommandId, type FeatureFlags, type SelectionInfo } from "@raasta/core";
import { lineInfoAt } from "./bidi.js";
import { headingLevel, listKind, parsePrefix } from "./markup.js";
import { scanJsxTag } from "./language.js";
import { treeUpTo } from "./syntax.js";

const NODE_COMMAND: Record<string, CommandId> = {
  StrongEmphasis: "bold",
  Emphasis: "italic",
  Strikethrough: "strike",
  InlineCode: "code",
  InlineMath: "inlineMath",
  Link: "link",
  Image: "image",
  Blockquote: "blockquote",
  FencedCode: "codeBlock",
  CodeBlock: "codeBlock",
  MathBlock: "mathBlock",
  Table: "table",
  FrontMatter: "frontmatter",
  OrderedList: "orderedList",
};

const INLINE_NODES = new Set(["StrongEmphasis", "Emphasis", "Strikethrough", "InlineCode", "InlineMath", "Link", "Image"]);

/** Commands active at the main selection head, for toolbar `aria-pressed` state. */
export function activeCommands(state: EditorState): SelectionInfo["active"] {
  const active: SelectionInfo["active"] = {};
  const head = state.selection.main.head;
  const tree = treeUpTo(state, head);
  const line = state.doc.lineAt(head);
  const visit = (n: SyntaxNode) => {
    const cmd = NODE_COMMAND[n.name];
    // Inline marks count only when the cursor is strictly inside them.
    if (cmd && (!INLINE_NODES.has(n.name) || (n.from < head && head < n.to))) active[cmd] = true;
    if (n.name === "JsxTag" || n.name === "JsxFlow") {
      const tag = scanJsxTag(state.sliceDoc(n.from, Math.min(n.to, n.from + 4000)), 0);
      if (tag?.name && /^[A-Z]/.test(tag.name)) active.component = tag.name;
    }
  };
  const seen = new Set<string>();
  for (const side of [-1, 1] as const) {
    for (let n: SyntaxNode | null = tree.resolveInner(head, side); n; n = n.parent) {
      const key = `${n.name}:${n.from}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (n.from <= head && head <= n.to) visit(n);
    }
  }
  const p = parsePrefix(line.text);
  const level = headingLevel(p);
  if (level) active.heading = level;
  const kind = listKind(p);
  if (kind === "task") {
    active.taskList = true;
    delete active.orderedList;
  } else if (kind === "bullet") active.bulletList = true;
  else if (kind === "ordered") active.orderedList = true;
  if (p.quote) {
    let n = line.number;
    while (n > 1 && parsePrefix(state.doc.line(n - 1).text).quote) n--;
    const kindMatch = /^[ \t]*>[ \t]?\[!(\w+)\]/.exec(state.doc.line(n).text);
    if (kindMatch) active.callout = kindMatch[1]!.toLowerCase();
  }
  if (!level && !kind && !p.quote && !active.codeBlock && !active.mathBlock && !active.table) active.paragraph = true;
  return active;
}

export function selectionInfo(state: EditorState, showInvisibles: boolean, features: FeatureFlags): SelectionInfo {
  const sel = state.selection.main;
  const line = state.doc.lineAt(sel.head);
  const dirOverride = leadingDirMark(line.text, blockPrefixLength(line.text)) ?? "auto";
  const info = lineInfoAt(state, treeUpTo(state, line.to), line.number);
  let selectedChars = 0;
  for (const r of state.selection.ranges) selectedChars += r.to - r.from;
  const around = state.sliceDoc(Math.max(0, sel.head - 1), Math.min(state.doc.length, sel.head + 1));
  const active = activeCommands(state);
  if (showInvisibles) active.toggleInvisibles = true;
  active.toggleDir = dirOverride === "auto" ? false : dirOverride;
  active.toggleLineNumbers = features.sourceLineNumbers;
  active.toggleActiveLine = features.sourceActiveLine;
  active.toggleWordWrap = features.sourceWordWrap;
  active.toggleMonospace = features.sourceMonospace;
  return {
    line: line.number,
    dir: info.dir,
    dirOverride,
    empty: sel.empty,
    active,
    selectedChars,
    nearZwnj: around.includes(ZWNJ),
  };
}
