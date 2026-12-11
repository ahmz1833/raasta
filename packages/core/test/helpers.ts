import type { Root } from "mdast";
import { createComponentRegistry, createPipeline } from "../src/index.js";

export const registry = createComponentRegistry([
  {
    name: "Callout",
    kind: "flow",
    hasChildren: true,
    props: {
      type: { type: "enum", options: ["info", "warning", "danger"], required: true },
      title: { type: "string" },
      count: { type: "number" },
      open: { type: "boolean" },
    },
  },
  {
    name: "Video",
    kind: "flow",
    hasChildren: false,
    props: { src: { type: "url", required: true }, autoplay: { type: "boolean" } },
  },
  { name: "Badge", kind: "text", hasChildren: true, props: { color: { type: "string" } } },
]);

export const pipeline = createPipeline({ registry });

/** JSON with compact `line:col-line:col` positions and estree payloads elided. */
export function compactTree(tree: Root | null): string {
  return JSON.stringify(
    tree,
    (key, value) => {
      if (key === "position" && value) {
        return `${value.start.line}:${value.start.column}-${value.end.line}:${value.end.column}`;
      }
      if (key === "estree") return "[estree]";
      return value;
    },
    2,
  );
}

/** Round-trip helper: parse then serialize (throws on syntax errors). */
export function roundTrip(source: string, p = pipeline): string {
  const r = p.parse(source);
  if (!r.tree) throw new Error(r.diagnostics[0]?.message ?? "parse failed");
  return p.serialize(r.tree);
}

/** Strip positions so trees from different sources can be compared. */
export function stripPositions<T>(node: T): T {
  return JSON.parse(JSON.stringify(node, (k, v) => (k === "position" || k === "estree" ? undefined : v)));
}
