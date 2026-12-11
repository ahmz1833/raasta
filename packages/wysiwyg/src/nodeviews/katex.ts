import { render } from "katex";

/** Render TeX into `el` (KaTeX output is generated markup with `trust: false`, never user HTML). */
export function renderTex(el: HTMLElement, tex: string, displayMode: boolean, errorLabel: string): boolean {
  try {
    render(tex, el, { displayMode, throwOnError: true, trust: false, strict: "ignore", output: "htmlAndMathml" });
    el.classList.remove("rst-math-error");
    el.removeAttribute("title");
    return true;
  } catch {
    el.textContent = tex;
    el.classList.add("rst-math-error");
    el.title = errorLabel;
    return false;
  }
}
