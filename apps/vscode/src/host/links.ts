/** Paths here are URI paths: `/`-separated on every platform. */
export interface LinkContext {
  documentPath: string;
  /** Folder of the workspace the document is in, for links starting with `/`. */
  workspacePath: string | null;
  /** Folders whose files may be opened. */
  roots: string[];
}

export type LinkTarget =
  | { kind: "external"; url: string }
  /** `anchor` is the part of the link from its `#` on, or empty. */
  | { kind: "file"; path: string; anchor: string }
  | { kind: "refused" };

const EXTERNAL = new Set(["http:", "https:", "mailto:", "tel:"]);

export function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}

function normalize(path: string): string {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return `/${out.join("/")}`;
}

function isInside(path: string, folder: string): boolean {
  const root = normalize(folder);
  return root === "/" || path === root || path.startsWith(`${root}/`);
}

/** Decides what a link in an untrusted document may open: a web address, or a file inside the given folders. */
export function resolveLink(href: string, context: LinkContext): LinkTarget {
  const refused: LinkTarget = { kind: "refused" };
  const text = href.trim();
  if (!text || /[\u0000-\u001f\u007f]/.test(text)) return refused;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith("//")) {
    try {
      const url = new URL(text.startsWith("//") ? `https:${text}` : text);
      return EXTERNAL.has(url.protocol) ? { kind: "external", url: url.href } : refused;
    } catch {
      return refused;
    }
  }
  let path = text.replace(/[?#].*$/s, "");
  if (!path) return refused;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* A stray "%" is part of the file name. */
  }
  if (path.includes("\\") || path.includes("\0")) return refused;
  const absolute = path.startsWith("/");
  if (absolute && !context.workspacePath) return refused;
  const resolved = normalize(`${absolute ? context.workspacePath : folderOf(context.documentPath)}/${path}`);
  if (!context.roots.some((root) => isInside(resolved, root))) return refused;
  return { kind: "file", path: resolved, anchor: /#.+$/s.exec(text)?.[0] ?? "" };
}
