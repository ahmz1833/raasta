/** The address of an image as the webview can load it. Anything that is not a relative path stays as written. */
export function imageUrl(src: string, documentBase: string, workspaceBase: string): string {
  if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//") || src.startsWith("#")) return src;
  const [, path = "", query = ""] = /^([^?#]*)(.*)$/s.exec(src)!;
  const encoded = path
    .split("/")
    .map((part) => {
      try {
        return encodeURIComponent(decodeURIComponent(part));
      } catch {
        return encodeURIComponent(part);
      }
    })
    .join("/");
  const base = src.startsWith("/") ? workspaceBase : documentBase;
  return `${base.replace(/\/$/, "")}/${encoded.replace(/^\/+/, "")}${query}`;
}

/** Heading anchors follow GitHub: lowercase, punctuation removed, spaces as hyphens. */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\u200c -]/gu, "")
    .replace(/ /g, "-");
}
