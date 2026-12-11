import { $, $$ } from "../lib/dom";

/** Links the architecture SVG nodes with the 4 pipeline steps on hover/focus. */
export function initArchitecture(): void {
  const section = $("#architecture");
  if (!section) return;

  const nodes = $$<SVGGElement>(".arch-node", section);
  const steps = $$<HTMLLIElement>(".arch-steps li", section);
  if (!nodes.length || !steps.length) return;

  // Map each step (0..3: Parse, Edit, Serialize, Render) to relevant SVG node indices:
  // 0:@raasta/react, 1:<raasta-editor>, 2:@raasta/editor, 3:wysiwyg, 4:source, 5:renderer, 6:@raasta/core
  const STEP_NODES: number[][] = [
    [6], // 1. Parse -> @raasta/core
    [2, 3, 4], // 2. Edit -> @raasta/editor, wysiwyg, source
    [6, 2], // 3. Serialize -> @raasta/core, @raasta/editor
    [5, 0, 1], // 4. Render -> renderer, wrappers
  ];

  const highlightNodes = (indices: number[] | null) => {
    nodes.forEach((n, i) => {
      const active = indices == null ? false : indices.includes(i);
      const dimmed = indices != null && !active;
      n.style.transition = "opacity 220ms ease, filter 220ms ease";
      n.style.opacity = dimmed ? "0.42" : "1";
      n.style.filter = active ? "drop-shadow(0 6px 14px rgba(11, 125, 120, 0.22))" : "";
    });
  };

  steps.forEach((li, stepIdx) => {
    li.style.cursor = "pointer";
    li.addEventListener("mouseenter", () => highlightNodes(STEP_NODES[stepIdx] ?? null));
    li.addEventListener("mouseleave", () => highlightNodes(null));
  });

  nodes.forEach((node, nodeIdx) => {
    node.style.cursor = "pointer";
    node.addEventListener("mouseenter", () => {
      highlightNodes([nodeIdx]);
      const matchingStep = STEP_NODES.findIndex((arr) => arr.includes(nodeIdx));
      steps.forEach((li, idx) => {
        li.style.opacity = matchingStep >= 0 && idx !== matchingStep ? "0.55" : "1";
        li.style.transition = "opacity 220ms ease";
      });
    });
    node.addEventListener("mouseleave", () => {
      highlightNodes(null);
      steps.forEach((li) => {
        li.style.opacity = "1";
      });
    });
  });
}
