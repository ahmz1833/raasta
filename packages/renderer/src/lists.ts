// Outside markers do not contribute to layout. Reserve room for the widest ordinal in the list.
export function orderedMarkerDigits(start: number, count: number): string | undefined {
  const width = Math.max(String(start).length, String(start + count - 1).length);
  return width > 2 ? String(Math.min(width, 10)) : undefined;
}

/** Block margins that follow the `lineSpacing` option, shared by the visual editor and the preview. */
export function blockSpacing(...margins: string[]): string {
  return margins.map((m) => `calc(${m} * var(--rst-line-spacing, 1))`).join(" ");
}

export function listMarkerCss(scope: string): string {
  // Set the marker on the item itself so a host reset on ul/ol cannot hide it by inheritance.
  const widths = Array.from({ length: 8 }, (_, i) => {
    const digits = i + 3;
    return `${scope} ol[data-rst-digits="${digits}"] > li { margin-inline-start: calc(${digits}ch + 0.75em); }`;
  });
  return `
${scope} :is(ul, ol) > li {
  display: list-item;
  list-style-position: outside;
  list-style-image: none;
  margin-inline: max(1.65em, 2ch + 0.6em);
}
${scope} ul > li { list-style-type: disc; }
${scope} :is(ul, ol) ul > li { list-style-type: circle; }
${scope} :is(ul, ol) :is(ul, ol) ul > li { list-style-type: square; }
${scope} ol > li { list-style-type: decimal; }
${scope} ol:where(:lang(fa)) > li:where([dir="rtl"]) { list-style-type: persian; }
${scope} li::marker { color: var(--rst-fg-muted, #656d76); font-variant-numeric: tabular-nums; }
${widths.join("\n")}
`;
}
