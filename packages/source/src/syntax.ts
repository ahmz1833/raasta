import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode, Tree } from "@lezer/common";
import { VERBATIM_BLOCKS, VERBATIM_INLINE } from "./language.js";

/** Parse at least up to `upto`, giving up after a short budget (falls back to the partial tree). */
export function treeUpTo(state: EditorState, upto: number, timeout = 50): Tree {
  return ensureSyntaxTree(state, upto, timeout) ?? syntaxTree(state);
}

export function ancestors(node: SyntaxNode | null): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let n = node; n; n = n.parent) out.push(n);
  return out;
}

/** Innermost node chain covering `pos`, looking at both sides of the position. */
export function nodesAt(tree: Tree, pos: number): SyntaxNode[] {
  const seen = new Set<string>();
  const out: SyntaxNode[] = [];
  for (const side of [-1, 1] as const) {
    for (const n of ancestors(tree.resolveInner(pos, side))) {
      const key = `${n.name}:${n.from}:${n.to}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(n);
      }
    }
  }
  return out;
}

function fencedCodeClosed(state: EditorState, node: SyntaxNode): boolean {
  let marks = 0;
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === "CodeMark" || c.name === "MathMark" || c.name === "FrontMatterMark") marks++;
  return marks >= 2 || state.doc.lineAt(node.from).number === state.doc.lineAt(node.to).number;
}

/**
 * True when `pos` sits inside code, math, front matter, a JSX/HTML tag, an expression or a URL —
 * places where typing helpers and paste normalization must not alter characters.
 */
export function inVerbatimContext(state: EditorState, pos: number, tree = treeUpTo(state, pos)): boolean {
  for (const n of nodesAt(tree, pos)) {
    if (VERBATIM_INLINE.has(n.name)) {
      if (n.from < pos && pos < n.to) return true;
    } else if (VERBATIM_BLOCKS.has(n.name)) {
      // At the very end of an unterminated fence the user is still typing code.
      if (n.from < pos && (pos < n.to || !fencedCodeClosed(state, n))) return true;
    }
  }
  return false;
}

/** Nearest ancestor (inclusive) whose name is in `names` and which contains `[from, to]`. */
export function enclosing(tree: Tree, from: number, to: number, names: ReadonlySet<string> | string): SyntaxNode | null {
  const match = typeof names === "string" ? (n: string) => n === names : (n: string) => names.has(n);
  for (const n of ancestors(tree.resolveInner(from, from === to ? -1 : 1))) {
    if (match(n.name) && n.from <= from && n.to >= to) return n;
  }
  if (from === to) {
    for (const n of ancestors(tree.resolveInner(from, 1))) {
      if (match(n.name) && n.from <= from && n.to >= to) return n;
    }
  }
  return null;
}
