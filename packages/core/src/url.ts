export type UrlContext = "link" | "image";

const SAFE_DATA_IMAGE = /^data:image\/(?:png|gif|jpe?g|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)[;,]/;
const SVG_DATA_IMAGE = /^data:image\/svg\+xml[;,]/;

/**
 * Whether a URL is safe to emit into `href`/`src`. Rejects `javascript:`,
 * `vbscript:` and non-image `data:` URLs. Browsers ignore ASCII whitespace
 * and control characters inside schemes (`java\tscript:`), so those are
 * stripped before the scheme is inspected.
 */
export function isSafeUrl(url: string, context: UrlContext = "link"): boolean {
  const compact = url.replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, "").toLowerCase();
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(compact)?.[1];
  if (!scheme) return true;
  if (scheme === "javascript" || scheme === "vbscript" || scheme === "livescript") return false;
  if (scheme === "data") {
    if (SAFE_DATA_IMAGE.test(compact)) return true;
    // SVG can carry script; it is inert only when loaded as an image.
    return context === "image" && SVG_DATA_IMAGE.test(compact);
  }
  return true;
}

/** JSX / HTML attribute names whose values are URLs. Lowercased for comparison. */
export const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  "href",
  "src",
  "srcset",
  "action",
  "formaction",
  "poster",
  "cite",
  "background",
  "data",
  "longdesc",
  "manifest",
  "ping",
  "icon",
  "xlinkhref",
  "xlink:href",
]);

/** Image-ish attributes, where SVG data URLs are inert. */
export const IMAGE_URL_ATTRIBUTES: ReadonlySet<string> = new Set(["src", "srcset", "poster", "background"]);

/** Split a `srcset` value into its URLs. */
export function srcsetUrls(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean);
}

/**
 * Open a user-activated link through the host hook when present (VS Code webviews and CMSs
 * must route navigation themselves); otherwise a new tab with no opener. Unsafe URLs are ignored.
 */
export function openLinkSafely(
  href: string,
  hook: ((href: string) => void) | undefined,
  win: Pick<Window, "open"> | null | undefined,
): boolean {
  if (!href || !isSafeUrl(href, "link")) return false;
  if (hook) hook(href);
  else win?.open(href, "_blank", "noopener,noreferrer");
  return true;
}
