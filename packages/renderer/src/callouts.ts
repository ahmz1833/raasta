import type { Blockquote, Nodes, Paragraph, Root, RootContent, Text } from "mdast";
import type { Callout } from "@raasta/core";

const MARKER_RE = /^\[!([A-Za-z][\w-]*)\]([+-])?[ \t]*([^\n]*)(?:\n|$)/;

function liftOne(node: Blockquote): Callout | null {
  const first = node.children[0];
  if (!first || first.type !== "paragraph") return null;
  const head = first.children[0];
  if (!head || head.type !== "text") return null;
  const m = MARKER_RE.exec(head.value);
  if (!m) return null;
  const rest = head.value.slice(m[0].length);
  const restInlines = [...(rest ? [{ ...head, value: rest } as Text] : []), ...first.children.slice(1)];
  const body = [...node.children.slice(1)];
  if (restInlines.length) body.unshift({ ...first, children: restInlines } as Paragraph);
  return {
    type: "callout",
    kind: m[1]!.toLowerCase(),
    title: m[3]!.trim() || null,
    fold: (m[2] as "+" | "-" | undefined) ?? null,
    children: body,
    position: node.position,
  } as Callout;
}

/**
 * Lift `> [!kind] Title` blockquotes into `callout` nodes when the pipeline did not.
 * Copy-on-write so caller-owned trees are never mutated.
 */
export function liftCallouts<T extends Nodes>(node: T): T {
  if (!("children" in node)) return node;
  let changed = false;
  const children = (node.children as RootContent[]).map((child) => {
    let next = liftCallouts(child as Nodes) as RootContent;
    if (next.type === "blockquote") {
      const lifted = liftOne(next);
      if (lifted) next = lifted as unknown as RootContent;
    }
    if (next !== child) changed = true;
    return next;
  });
  return changed ? ({ ...node, children } as T) : node;
}

export type { Root };
