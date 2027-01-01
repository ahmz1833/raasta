import type { ColorMode, ExportSource } from "./index.js";
import { colorReader } from "./preview.js";

export interface CodeRun {
  text: string;
  token: string;
}

// Probe one span per class combination so the renderer stylesheet handles token priority and host overrides.
export function measureCodeTokens(source: ExportSource, mode: ColorMode, tokens: Set<string>) {
  if (!tokens.size) return {};
  const host = source.preview?.dom ?? source.editor.root.querySelector(".rst-preview") ?? source.editor.root;
  const doc = host.ownerDocument;
  const view = doc.defaultView!;
  const content = host.querySelector<HTMLElement>(".rst-content");
  const sample = content ? (content.cloneNode(false) as HTMLElement) : doc.createElement("div");
  sample.removeAttribute("id");
  sample.classList.add("rst-content");
  sample.hidden = true;
  sample.inert = true;
  const block = doc.createElement("div");
  block.className = "rst-code-block";
  const code = doc.createElement("code");
  code.dataset.rstScheme = mode;
  sample.appendChild(block).appendChild(doc.createElement("pre")).append(code);
  for (const token of tokens) {
    const span = doc.createElement("span");
    span.className = token;
    code.append(span);
  }
  (content?.parentElement ?? host).append(sample);
  try {
    const color = colorReader(doc);
    const base = view.getComputedStyle(code).color;
    return Object.fromEntries(
      Array.from(code.children, (span) => {
        const css = view.getComputedStyle(span);
        return [
          span.className,
          {
            color: css.color === base ? null : color(css.color),
            bold: Number(css.fontWeight) >= 600,
            italic: css.fontStyle === "italic",
            underline: css.textDecorationLine.includes("underline"),
          },
        ];
      }),
    );
  } finally {
    sample.remove();
  }
}
