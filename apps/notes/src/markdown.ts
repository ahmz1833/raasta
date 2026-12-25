const ALLOWED_EXTENSION = /\.(md|markdown|txt)$/i;
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_FILENAME_LENGTH = 120;

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function extractTitle(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  return base.replace(ALLOWED_EXTENSION, "").trim();
}

function toSafeFilename(title: string): string {
  const raw = typeof title === "string" ? title : "";
  let name = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/-+/g, "-")
    .replace(/^[\s-]+|[\s-]+$/g, "")
    .replace(/\.md$/i, "")
    .replace(/^[.\s-]+|[.\s-]+$/g, "");

  const chars = Array.from(name);
  if (chars.length > MAX_FILENAME_LENGTH) {
    name = chars
      .slice(0, MAX_FILENAME_LENGTH)
      .join("")
      .replace(/[.\s-]+$/g, "");
  }

  if (!name) return "note.md";
  if (RESERVED_WINDOWS_NAME.test(name)) name = `_${name}`;
  return `${name}.md`;
}

export async function readMarkdown(file: File): Promise<{ title: string; content: string }> {
  if (!file || typeof file.name !== "string" || typeof file.arrayBuffer !== "function") {
    throw new Error("Invalid file");
  }

  const base = file.name.split(/[/\\]/).pop() ?? file.name;
  if (!ALLOWED_EXTENSION.test(base)) {
    throw new Error("Unsupported file type: expected .md, .markdown, or .txt");
  }

  const buffer = await file.arrayBuffer().catch(() => {
    throw new Error("Could not read file.");
  });
  let content: string;
  try {
    content = utf8Decoder.decode(buffer);
  } catch {
    throw new Error("File is not valid UTF-8.");
  }

  return {
    title: extractTitle(base),
    content,
  };
}

export function downloadMarkdown(title: string, content: string): void {
  const body = typeof content === "string" ? content : "";
  const blob = new Blob([body], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = toSafeFilename(title);
  link.hidden = true;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
