const variants = [
  { kinds: ["tip", "hint", "success", "check", "done"], color: "var(--rst-success, #2f9e44)" },
  { kinds: ["warning", "caution", "attention"], color: "var(--rst-warning, #e8590c)" },
  { kinds: ["danger", "error", "bug", "failure", "fail"], color: "var(--rst-danger, #e03131)" },
  { kinds: ["important", "abstract", "summary", "example"], color: "#7048e8" },
  { kinds: ["quote", "cite"], color: "var(--rst-fg-muted, #868e96)" },
  { kinds: ["question", "faq", "help"], color: "#f08c00" },
];

const icons = [
  { kinds: ["warning", "caution", "danger", "error"], path: "M12 3 2 20h20L12 3z M12 10v4M12 17h.01" },
  {
    kinds: ["tip", "hint"],
    path: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z",
  },
];

function iconSvg(path?: string) {
  const shape = path ? `<path d='${path}'/>` : "<circle cx='12' cy='12' r='9'/><path d='M12 11v5M12 8h.01'/>";
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${shape}</svg>`;
}

export function calloutAppearance(kind: string) {
  const variant = variants.find((v) => v.kinds.includes(kind));
  const icon = icons.find((v) => v.kinds.includes(kind));
  return { variant: variant?.kinds[0] ?? "note", svg: iconSvg(icon?.path) };
}

function selector(kinds: string[]) {
  return ".rst-content .rst-callout:is(" + kinds.map((kind) => `[data-callout="${kind}"]`).join(", ") + ")";
}

export const calloutCss = [
  ...variants.map(({ kinds, color }) => `${selector(kinds)} { --_c: ${color}; }`),
  ...[...icons, { kinds: [], path: undefined }].map(({ kinds, path }) => {
    const prefix = kinds.length ? selector(kinds) : ".rst-content";
    return `${prefix} .rst-callout-title::before { --_icon: url("data:image/svg+xml,${encodeURIComponent(iconSvg(path))}"); }`;
  }),
].join("\n");
