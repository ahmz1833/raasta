import { describe, expect, it, vi } from "vitest";
import { mountMermaidDiagram, sanitizeMermaidSvg } from "./mermaid.js";

describe("sanitizeMermaidSvg", () => {
  it("strips active tags, event handlers, and unsafe links while preserving safe SVG structure", () => {
    const rawSvg = [
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 80" onclick="alert(1)">',
      '<style>@import url(https://evil.test/x.css); .node { fill: red; }</style>',
      "<script>alert(1)</script>",
      "<foreignObject width='100' height='50'><div>xss</div></foreignObject>",
      '<a href="javascript:alert(1)"><text x="10" y="20">Bad</text></a>',
      '<a href="#node-a"><text x="10" y="40">Anchor</text></a>',
      '<a xlink:href="https://example.com" style="fill: blue;" onmouseover="alert(2)"><rect width="20" height="20"/></a>',
      "</svg>",
    ].join("");

    const setAttrSpy = vi.spyOn(Element.prototype, "setAttribute");
    const out = sanitizeMermaidSvg(rawSvg, document, "test-nonce");
    const styleSetAttrs = setAttrSpy.mock.calls.filter(([name]) => String(name).toLowerCase() === "style");
    setAttrSpy.mockRestore();

    expect(out).not.toBeNull();
    expect(styleSetAttrs).toEqual([]);
    expect(out!.getAttribute("role")).toBe("img");
    expect(out!.getAttribute("onclick")).toBeNull();
    expect(out!.querySelector("script")).toBeNull();
    expect(out!.querySelector("foreignObject, foreignobject")).toBeNull();

    const styleEl = out!.querySelector("style")!;
    expect(styleEl.getAttribute("nonce")).toBe("test-nonce");
    expect(styleEl.textContent).not.toContain("@import");
    expect(styleEl.textContent).toContain(".node { fill: red; }");

    const anchors = [...out!.querySelectorAll("a")];
    expect(anchors[0]!.getAttribute("href")).toBeNull();
    expect(anchors[1]!.getAttribute("href")).toBe("#node-a");
    expect(anchors[2]!.getAttribute("xlink:href")).toBe("https://example.com");
    expect(anchors[2]!.getAttribute("onmouseover")).toBeNull();
    // Inline styles are applied via CSSOM rather than `setAttribute("style", ...)`.
    expect((anchors[2] as unknown as SVGElement).style.fill).toBe("blue");
  });

  it("returns null on malformed or non-SVG markup", () => {
    expect(sanitizeMermaidSvg("", document)).toBeNull();
    expect(sanitizeMermaidSvg("<div>not svg</div>", document)).toBeNull();
  });
});

describe("mountMermaidDiagram", () => {
  it("clears container for empty diagram code", () => {
    const host = document.createElement("div");
    host.innerHTML = "<p>old</p>";
    const cancel = mountMermaidDiagram(host, "   \n  ");
    expect(host.childNodes).toHaveLength(0);
    expect(host.dataset.mermaidState).toBeUndefined();
    cancel();
  });

  it("renders a sanitized error fallback when Mermaid fails and respects cancellation", async () => {
    vi.doMock("mermaid", () => ({
      default: {
        initialize: vi.fn(),
        render: vi.fn(async () => {
          throw new Error("Syntax error in diagram <img onerror=alert(1)>");
        }),
      },
    }));

    // Test cancelled mount does not overwrite after cancellation.
    const hostCancelled = document.createElement("div");
    const cancel = mountMermaidDiagram(hostCancelled, "invalid-diagram-1", { loadingMessage: "Loading..." });
    expect(hostCancelled.dataset.mermaidState).toBe("loading");
    expect(hostCancelled.textContent).toBe("Loading...");
    cancel();

    const hostErr = document.createElement("div");
    mountMermaidDiagram(hostErr, "invalid-diagram-2", { errorMessage: "Bad diagram" });
    await vi.waitFor(() => {
      expect(hostErr.dataset.mermaidState).toBe("error");
    });
    expect(hostErr.querySelector(".rst-mermaid-error-title")?.textContent).toBe("Bad diagram");
    expect(hostErr.querySelector("img")).toBeNull();
    expect(hostErr.querySelector(".rst-mermaid-error-detail")?.textContent).toContain("<img onerror=alert(1)>");
    vi.doUnmock("mermaid");
  });
});
