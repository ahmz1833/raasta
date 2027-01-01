export function renderedHeadings(dom: HTMLElement) {
  return [...dom.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")];
}

/** Heading anchors follow GitHub: lowercase, punctuation removed, spaces as hyphens. */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\u200c -]/gu, "")
    .replace(/ /g, "-");
}

function fragment(href: string): string {
  const anchor = href.slice(1);
  try {
    return decodeURIComponent(anchor);
  } catch {
    return anchor;
  }
}

export function findHeading<T>(headings: T[], href: string, text: (heading: T) => string): T | undefined {
  const name = fragment(href).toLowerCase();
  return headings.find((h) => headingSlug(text(h)) === name);
}

interface LinkTarget {
  readonly dom: HTMLElement;
  flush?(): void;
}

export function scrollToAnchor(view: LinkTarget, href: string): void {
  view.flush?.();
  const id = fragment(href);
  const target =
    [...view.dom.querySelectorAll("[id]")].find((el) => el.id === id) ??
    findHeading(renderedHeadings(view.dom), href, (h) => h.textContent);
  target?.scrollIntoView({ block: "start" });
}

/** Handle document fragments locally and let the host decide how to open other links. */
export function bindPreviewLinks(view: LinkTarget, open: (href: string) => void): () => void {
  const click = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (!link || !view.dom.contains(link)) return;
    event.preventDefault();
    const href = link.getAttribute("href")!;
    if (href.startsWith("#")) scrollToAnchor(view, href);
    else open(href);
  };
  view.dom.addEventListener("click", click);
  return () => view.dom.removeEventListener("click", click);
}
