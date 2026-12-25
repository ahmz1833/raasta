import { isNode, isMap, parseDocument } from "yaml";
import { cleanName } from "../organization";

// Leave the original bytes outside the tags value alone, including comments and CRLF.
function inspect(source: string) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(source);
  if (!opening) return;
  const rest = source.slice(opening[0].length);
  const close = /^(?:---|\.\.\.)[ \t]*\r?$/m.exec(rest);
  if (!close) throw new Error("Unclosed YAML frontmatter.");
  const doc = parseDocument(rest.slice(0, close.index), { schema: "core" });
  if (doc.errors.length || (doc.contents && !isMap(doc.contents))) throw new Error("Invalid YAML frontmatter.");
  const node = doc.get("tags", true);
  if (node != null && !isNode(node)) throw new Error("Unsupported YAML tags.");
  const value = node?.toJS(doc, { maxAliasCount: 0 });
  const tags = value == null ? [] : Array.isArray(value) ? value : [value];
  if (!tags.every((tag) => typeof tag === "string")) throw new Error("Unsupported YAML tags.");
  return { offset: opening[0].length, range: node?.range, tags: tags as string[] };
}

export function readTags(source: string) {
  try {
    return inspect(source)?.tags.map((tag) => cleanName(tag, true)) ?? [];
  } catch {
    return [];
  } // malformed metadata must not prevent editing the source
}

export function editTag(source: string, raw: string, add: boolean) {
  const name = cleanName(raw, true);
  const header = inspect(source);
  const tags = header?.tags ?? [];
  const next = tags.filter((tag) => cleanName(tag, true) !== name);
  if (add) next.push(name);
  const value = JSON.stringify(next);
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  if (!header) return ["---", "tags: " + value, "---", source].join(newline);
  if (!header.range) return source.slice(0, header.offset) + "tags: " + value + newline + source.slice(header.offset);
  const start = header.offset + header.range[0],
    end = header.offset + header.range[1];
  const suffix = source.slice(start, end).endsWith("\n") ? newline : "";
  const result = source.slice(0, start) + " " + value + suffix + source.slice(end);
  inspect(result);
  return result;
}
