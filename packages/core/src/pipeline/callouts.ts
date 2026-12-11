import type { Blockquote, Nodes, Paragraph, Parents, PhrasingContent, Root, Text } from "mdast";
import type { Handle, Info, State } from "mdast-util-to-markdown";
import type { Callout } from "../mdast-ext.js";
import type { LineIndex } from "./positions.js";

const MARKER_RE = /^\[!([A-Za-z][\w-]*)\]([+-])?(?=[ \t\n]|$)/;
const KIND_RE = /^[A-Za-z][\w-]*$/;
const CONTINUATION_PREFIX_RE = /[ \t]*(?:>[ \t]*)*/y;

/** Replace `> [!kind]± title` blockquotes (at any depth) with `callout` nodes. */
export function liftCallouts(tree: Root, source: string, lines: LineIndex): void {
  walk(tree);

  function walk(parent: Parents): void {
    const children = parent.children as Nodes[];
    for (let i = 0; i < children.length; i++) {
      const child = children[i]!;
      if ("children" in child) walk(child as Parents);
      if (child.type === "blockquote") {
        const callout = toCallout(child);
        if (callout) children[i] = callout;
      }
    }
  }

  function toCallout(quote: Blockquote): Callout | null {
    const para = quote.children[0];
    if (para?.type !== "paragraph") return null;
    const first = para.children[0];
    const start = first?.position?.start.offset;
    if (first?.type !== "text" || start === undefined) return null;
    const m = MARKER_RE.exec(first.value);
    // An escaped `\[!note]` stays a literal blockquote.
    if (!m || !source.startsWith(m[0], start)) return null;
    const markerEnd = start + m[0].length;

    // Find where the marker line ends inside the paragraph.
    let titleEnd = para.position?.end.offset ?? source.length;
    const body: PhrasingContent[] = [];
    let split = -1;
    for (let i = 0; i < para.children.length; i++) {
      const c = para.children[i]!;
      const cs = c.position?.start.offset;
      const ce = c.position?.end.offset;
      if (cs === undefined || ce === undefined) return null;
      if (c.type === "break") {
        titleEnd = cs;
        split = i + 1;
        break;
      }
      if (c.type === "text") {
        const nl = c.value.indexOf("\n");
        if (nl === -1) continue;
        const srcNl = source.indexOf("\n", Math.max(cs, i === 0 ? markerEnd : cs));
        if (srcNl === -1 || srcNl >= ce) return null;
        titleEnd = srcNl;
        const rest = c.value.slice(nl + 1);
        if (rest) {
          CONTINUATION_PREFIX_RE.lastIndex = srcNl + 1;
          CONTINUATION_PREFIX_RE.exec(source);
          const restStart = CONTINUATION_PREFIX_RE.lastIndex;
          body.push({
            type: "text",
            value: rest,
            position: { start: { ...lines.lineCol(restStart), offset: restStart }, end: c.position!.end },
          } satisfies Text);
        }
        split = i + 1;
        break;
      }
      // A construct spanning the marker line's end cannot be split cleanly.
      if (source.slice(cs, ce).includes("\n")) return null;
    }
    if (split !== -1) body.push(...para.children.slice(split));

    const titleText = source.slice(markerEnd, titleEnd).trim();
    const rawKind = m[1]!;
    const kind = rawKind.toLowerCase();
    const children: Callout["children"] = [];
    if (body.length > 0) {
      children.push({
        type: "paragraph",
        children: body,
        position: { start: body[0]!.position!.start, end: para.position!.end },
      } satisfies Paragraph);
    }
    children.push(...quote.children.slice(1));

    const callout: Callout = {
      type: "callout",
      kind,
      title: titleText === "" ? null : titleText,
      fold: (m[2] as "+" | "-" | undefined) ?? null,
      children,
    };
    if (rawKind !== kind) callout.data = { kindSource: rawKind };
    if (quote.position) callout.position = quote.position;
    return callout;
  }
}

const SETEXT_LINE_RE = /^ {0,3}(?:=+|-+)[ \t]*$/;

/** Serialize a callout as `> [!kind]± title` followed by its body inside the same blockquote. */
export const calloutHandler: Handle = (node: Callout, _parent, state: State, info: Info) => {
  const source = node.data?.kindSource;
  const kind =
    source && source.toLowerCase() === node.kind ? source : KIND_RE.test(node.kind) ? node.kind : "note";
  const title = node.title?.replace(/\s*[\r\n]+\s*/g, " ").trim();
  const head = `[!${kind}]${node.fold ?? ""}${title ? ` ${title}` : ""}`;

  const exit = state.enter("blockquote");
  const tracker = state.createTracker(info);
  tracker.move("> ");
  tracker.shift(2);
  tracker.move(head + "\n");
  const flow = node.children.length > 0 ? state.containerFlow(node, tracker.current()) : "";
  exit();

  let value = head;
  if (flow) {
    // A leading paragraph continues the marker line's paragraph, which is how it parses back.
    // Anything else (or a line that would turn the head into a setext heading) needs a blank line.
    const firstLine = flow.slice(0, flow.indexOf("\n") === -1 ? undefined : flow.indexOf("\n"));
    const join = node.children[0]!.type === "paragraph" && !SETEXT_LINE_RE.test(firstLine);
    value += (join ? "\n" : "\n\n") + flow;
  }
  return state.indentLines(value, (line, _l, blank) => ">" + (blank ? "" : " ") + line);
};
