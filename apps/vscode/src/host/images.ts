const EXTENSIONS: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/gif": [".gif"],
  "image/webp": [".webp"],
  "image/avif": [".avif"],
  "image/bmp": [".bmp"],
  "image/svg+xml": [".svg"],
};

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** A file name that is safe on every platform, or null when the file is not an image we save. */
export function imageFileName(name: string, mime: string): string | null {
  const allowed = EXTENSIONS[mime.toLowerCase().split(";")[0]!.trim()];
  if (!allowed) return null;
  const base = name.replace(/^.*[\\/]/s, "").normalize("NFC");
  const dot = base.lastIndexOf(".");
  const extension = dot > 0 ? base.slice(dot).toLowerCase() : "";
  let stem = (dot > 0 ? base.slice(0, dot) : base)
    .replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100);
  if (!stem || RESERVED.test(stem)) stem = "image";
  return stem + (allowed.includes(extension) ? extension : allowed[0]);
}

/** `photo.png`, `photo-1.png`, `photo-2.png`, … */
export function numbered(fileName: string, n: number): string {
  if (n === 0) return fileName;
  const dot = fileName.lastIndexOf(".");
  return `${fileName.slice(0, dot)}-${n}${fileName.slice(dot)}`;
}

/** Persian letters stay readable in the source; only characters with a meaning in Markdown or URLs are encoded. */
export function markdownPath(fileName: string): string {
  return fileName.replace(
    /[%#?\s()<>[\]\\&"']/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
  );
}
