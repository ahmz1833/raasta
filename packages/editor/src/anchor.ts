/** GitHub's form of a heading in links: lowercase, punctuation removed, spaces as hyphens. */
const slug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\u200c -]/gu, "")
    .replace(/ /g, "-");

/** The element that a link such as `#my-heading` names. Footnotes have ids. Headings are found by their text. */
export function findAnchor(root: Element, href: string): Element | undefined {
  let anchor = href.slice(1);
  try {
    anchor = decodeURIComponent(anchor);
  } catch {
    /* A stray "%" is part of the name. */
  }
  anchor = anchor.toLowerCase();
  return (
    [...root.querySelectorAll("[id]")].find((el) => el.id.toLowerCase() === anchor) ??
    [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].find((el) => slug(el.textContent ?? "") === anchor)
  );
}
