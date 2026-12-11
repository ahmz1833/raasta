import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToDom } from "./index.js";

describe("strict CSP compatibility", () => {
  afterEach(() => vi.restoreAllMocks());

  it("applies KaTeX layout styles through CSSOM, never via setAttribute('style')", () => {
    const setAttribute = vi.spyOn(Element.prototype, "setAttribute");
    const frag = renderToDom("$$\n\\frac{a}{b} + \\sqrt{x^2}\n$$\n\nمتن $x_1$ متن\n");
    expect(setAttribute.mock.calls.filter(([name]) => name.toLowerCase() === "style")).toHaveLength(0);

    const host = document.createElement("div");
    host.append(frag);
    expect(host.querySelector(".katex")).not.toBeNull();
    const styled = [...host.querySelectorAll<HTMLElement>(".katex-html *")].filter((el) => el.style.cssText !== "");
    expect(styled.length).toBeGreaterThan(0);
    expect(host.querySelector("[data-rst-style]")).toBeNull();
  });
});
