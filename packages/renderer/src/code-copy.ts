const icons = {
  copy: "M9 9h12v12H9z M5 15H3V3h12v2",
  copied: "M4 12l5 5L20 6",
  copyFailed: "M6 6l12 12M18 6 6 18",
};

export function createCodeCopyButton(doc: Document, getCode: () => string, t: (key: string) => string) {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "rst-code-copy";
  button.dataset.action = "copy";
  button.setAttribute("aria-live", "polite");
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(svg.namespaceURI, "path");
  svg.append(path);
  button.append(svg);

  function show(state: keyof typeof icons) {
    path.setAttribute("d", icons[state]);
    button.dataset.state = state;
    button.title = t(`code.${state}`);
    button.setAttribute("aria-label", button.title);
  }
  show("copy");
  let reset: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener("click", async () => {
    if (button.getAttribute("aria-busy") === "true") return;
    button.setAttribute("aria-busy", "true");
    clearTimeout(reset);
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error("Clipboard unavailable");
      await clipboard.writeText(getCode());
      show("copied");
    } catch {
      show("copyFailed");
    }
    button.removeAttribute("aria-busy");
    reset = setTimeout(() => show("copy"), 1600);
  });
  return button;
}

export function codeCopyCss(scope: string): string {
  return `
${scope} .rst-code-copy {
  display: inline-grid; place-items: center; margin-inline-start: auto;
  width: 1.875rem; height: 1.875rem; flex: none; padding: 0;
  border: 1px solid transparent; border-radius: 6px;
  background: transparent; color: inherit; cursor: pointer;
}
${scope} .rst-code-copy:is(:hover, :focus-visible) {
  background: var(--rst-surface, rgba(127, 127, 127, 0.14)); color: var(--rst-fg, inherit);
  border-color: var(--rst-border, #d0d7de);
}
${scope} .rst-code-copy:focus-visible { outline: 2px solid var(--rst-accent, currentColor); outline-offset: 1px; }
${scope} .rst-code-copy[data-state="copied"] { color: var(--rst-success, #16834a); }
${scope} .rst-code-copy[data-state="copyFailed"] { color: var(--rst-danger, #cf222e); }
`;
}
