import { afterEach, describe, expect, it, vi } from "vitest";
import type { MdxComponentSpec } from "@raasta/core";
import { createPreview, type PreviewHandle } from "./index.js";

let handles: PreviewHandle[] = [];
afterEach(() => {
  for (const h of handles) h.destroy();
  handles = [];
  document.body.replaceChildren();
});

function setup(options = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const p = createPreview(container, options);
  handles.push(p);
  return p;
}

const blocksOf = (p: PreviewHandle) => [...p.dom.querySelectorAll<HTMLElement>(".rst-content > [data-source-line]")];

describe("createPreview", () => {
  it("builds the .rst-preview > .rst-content structure", () => {
    const p = setup({ locale: "fa" });
    p.update("# سلام\n\nمتن");
    p.flush();
    expect(p.dom.matches(".rst-preview")).toBe(true);
    const content = p.dom.querySelector(".rst-content")!;
    expect(content.getAttribute("dir")).toBe("rtl");
    expect(content.getAttribute("lang")).toBe("fa");
    expect(blocksOf(p).map((b) => b.getAttribute("data-source-line"))).toEqual(["1", "3"]);
  });

  it("throttles updates to one render per frame", async () => {
    const p = setup();
    p.update("a");
    p.update("b");
    p.update("c");
    expect(p.dom.querySelector(".rst-content")!.textContent).toBe("");
    await new Promise((r) => setTimeout(r, 40));
    expect(p.dom.querySelector(".rst-content")!.textContent).toBe("c");
  });

  it("reuses unchanged blocks and shifts their source lines", () => {
    const p = setup({ locale: "fa" });
    p.update("# عنوان\n\n$$\nx^2\n$$\n\nپاراگراف");
    p.flush();
    const [h1, math, para] = blocksOf(p);
    p.update("# عنوان\n\n$$\nx^2\n$$\n\nپاراگراف تغییرکرده");
    p.flush();
    const after = blocksOf(p);
    expect(after[0]).toBe(h1);
    expect(after[1]).toBe(math);
    expect(after[2]).not.toBe(para);
    expect(after[2]!.textContent).toBe("پاراگراف تغییرکرده");

    p.update("مقدمه\n\n# عنوان\n\n$$\nx^2\n$$\n\nپاراگراف تغییرکرده");
    p.flush();
    const shifted = blocksOf(p);
    expect(shifted[1]).toBe(h1);
    expect(shifted[2]).toBe(math);
    expect(shifted.map((b) => b.getAttribute("data-source-line"))).toEqual(["1", "3", "5", "9"]);
    expect(math!.getAttribute("data-source-end-line")).toBe("7");
  });

  it("handles duplicate and removed blocks", () => {
    const p = setup();
    p.update("x\n\nx\n\ny");
    p.flush();
    expect(blocksOf(p).map((b) => b.textContent)).toEqual(["x", "x", "y"]);
    p.update("y\n\nx");
    p.flush();
    expect(blocksOf(p).map((b) => b.textContent)).toEqual(["y", "x"]);
    expect(p.dom.querySelector(".rst-content")!.querySelectorAll("p").length).toBe(2);
  });

  it("re-renders when the previous block's direction changes a neutral block", () => {
    const p = setup();
    p.update("سلام\n\n123");
    p.flush();
    expect(blocksOf(p)[1]!.getAttribute("dir")).toBe("rtl");
    p.update("hello\n\n123");
    p.flush();
    expect(blocksOf(p)[1]!.getAttribute("dir")).toBe("ltr");
  });

  it("mounts components and destroys them when their block is replaced", () => {
    const destroy = vi.fn();
    const mount = vi.fn((el: HTMLElement) => {
      el.append(document.createElement("hr"));
      return { destroy };
    });
    const spec: MdxComponentSpec = { name: "Widget", kind: "flow", hasChildren: false, mount };
    const p = setup({ components: [spec] });
    p.update('<Widget a="1" />\n\nمتن');
    p.flush();
    expect(mount).toHaveBeenCalledTimes(1);
    p.update('<Widget a="1" />\n\nمتن دیگر');
    p.flush();
    expect(mount).toHaveBeenCalledTimes(1);
    p.update('<Widget a="2" />\n\nمتن دیگر');
    p.flush();
    expect(mount).toHaveBeenCalledTimes(2);
    expect(destroy).toHaveBeenCalledTimes(1);
    p.destroy();
    expect(destroy).toHaveBeenCalledTimes(2);
  });

  it("falls back to a full render for footnotes and keeps them correct", () => {
    const p = setup();
    p.update("a[^1]\n\n[^1]: b");
    p.flush();
    expect(p.dom.querySelector("section.footnotes")).not.toBeNull();
    p.update("a[^1] c\n\n[^1]: b");
    p.flush();
    expect(p.dom.querySelectorAll("section.footnotes").length).toBe(1);
  });

  it("resolves reference links across blocks and invalidates when definitions change", () => {
    const p = setup();
    p.update("[x][r]\n\n[r]: https://a.example");
    p.flush();
    expect(p.dom.querySelector("a")!.getAttribute("href")).toBe("https://a.example");
    p.update("[x][r]\n\n[r]: https://b.example");
    p.flush();
    expect(p.dom.querySelector("a")!.getAttribute("href")).toBe("https://b.example");
  });

  it("shows unknown components and expressions in editor target", () => {
    const p = setup();
    p.update("<Foo>\nx\n</Foo>");
    p.flush();
    expect(p.dom.querySelector(".rst-component-unknown")).not.toBeNull();
  });

  it("setOptions re-renders with new options", () => {
    const p = setup();
    p.update("123");
    p.flush();
    p.setOptions({ dir: "ltr", locale: "en" });
    expect(p.dom.querySelector(".rst-content")!.getAttribute("dir")).toBe("ltr");
    expect(blocksOf(p)[0]!.getAttribute("dir")).toBe("ltr");
  });

  it("patches a single edited paragraph in-place without touching sibling blocks", () => {
    const p = setup();
    p.update("# عنوان\n\nپاراگراف اول\n\nپاراگراف دوم");
    p.flush();
    const [h1, p1, p2] = blocksOf(p);
    p.update("# عنوان\n\nپاراگراف اول ویرایش‌شده\n\nپاراگراف دوم");
    p.flush();
    const after = blocksOf(p);
    expect(after[0]).toBe(h1);
    expect(after[1]).not.toBe(p1);
    expect(after[1]!.textContent).toBe("پاراگراف اول ویرایش‌شده");
    expect(after[1]!.getAttribute("data-source-line")).toBe("3");
    expect(after[2]).toBe(p2);
    expect(after[2]!.getAttribute("data-source-line")).toBe("5");
  });

  it("debounces rapid updates on large documents and flushes immediately on demand", async () => {
    const p = setup();
    const base = Array.from({ length: 120 }, (_, i) => `پاراگراف شمارهٔ ${i + 1} برای آزمایش کارایی پیش‌نمایش زنده.`).join("\n\n");
    p.update(base);
    p.flush();
    const firstBefore = blocksOf(p)[0]!.textContent;
    p.update(base.replace("شمارهٔ 1", "شمارهٔ 1 الف"));
    p.update(base.replace("شمارهٔ 1", "شمارهٔ 1 الف ب"));
    // Within 30ms of rapid edits on a >4KB doc, the debounced render should not have blocked yet.
    await new Promise((r) => setTimeout(r, 30));
    expect(blocksOf(p)[0]!.textContent).toBe(firstBefore);
    p.flush();
    expect(blocksOf(p)[0]!.textContent).toContain("شمارهٔ 1 الف ب");
  });
});

describe("scroll mapping", () => {
  /** Fake layout: each [data-source-line] element gets a fixed document top/height. */
  function layout(p: PreviewHandle, boxes: Record<string, [number, number]>) {
    let scrollTop = 0;
    Object.defineProperty(p.dom, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (v: number) => {
        scrollTop = v;
        p.dom.dispatchEvent(new Event("scroll"));
      },
    });
    p.dom.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500, width: 300 }) as DOMRect;
    for (const el of p.dom.querySelectorAll<HTMLElement>("[data-source-line]")) {
      const box = boxes[`${el.tagName.toLowerCase()}:${el.getAttribute("data-source-line")}`];
      el.getBoundingClientRect = () =>
        (box ? { top: box[0] - scrollTop, height: box[1], bottom: box[0] + box[1] - scrollTop, width: 300 } : { top: 0, height: 0, bottom: 0, width: 0 }) as DOMRect;
    }
    return { get scrollTop() { return scrollTop; } };
  }

  const DOC = "# a\n\n| h |\n|---|\n| 1 |\n| 2 |\n| 3 |\n\nparagraph\n\n$$\nx\n$$";
  // line 1: h1 0..40, table 3..7 at 60..260 (rows 40px each), p 9 at 280..310, math 11..13 at 330..430

  function setupScroll() {
    const p = setup();
    p.update(DOC);
    p.flush();
    const s = layout(p, {
      "h1:1": [0, 40],
      "table:3": [60, 200],
      "tr:3": [60, 40],
      "tr:5": [100, 40],
      "tr:6": [140, 40],
      "tr:7": [180, 40],
      "p:9": [280, 30],
      "div:11": [330, 100],
    });
    return { p, s };
  }

  it("scrollToLine targets nested rows precisely and interpolates inside tall blocks", () => {
    const { p, s } = setupScroll();
    p.scrollToLine(6);
    expect(s.scrollTop).toBe(140);
    p.scrollToLine(9);
    expect(s.scrollTop).toBe(280);
    p.scrollToLine(12);
    expect(s.scrollTop).toBe(363);
    p.scrollToLine(8);
    expect(s.scrollTop).toBe(260);
    p.scrollToLine(1);
    expect(s.scrollTop).toBe(0);
  });

  it("reuses anchor geometry across scrolls and remeasures after layout or content changes", () => {
    let resize = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    try {
      const p = setup();
      p.update("First\n\nSecond");
      p.flush();
      layout(p, { "p:1": [0, 40], "p:3": [60, 40] });
      const first = blocksOf(p)[0]!;
      const measure = vi.spyOn(first, "getBoundingClientRect");
      p.scrollToLine(3);
      expect(p.getTopLine()).toBe(3);
      p.scrollToLine(1);
      expect(measure).toHaveBeenCalledTimes(1);
      resize();
      p.getTopLine();
      expect(measure).toHaveBeenCalledTimes(2);
      p.update("First\n\nSecond edited");
      p.flush();
      p.getTopLine();
      expect(measure).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("getTopLine inverts the mapping", () => {
    const { p, s } = setupScroll();
    p.scrollToLine(5);
    expect(s.scrollTop).toBe(100);
    expect(p.getTopLine()).toBe(5);
    p.scrollToLine(11);
    expect(p.getTopLine()).toBe(11);
    p.scrollToLine(13);
    expect(p.getTopLine()).toBe(13);
  });

  it("onScroll reports user scrolling but not programmatic scrollToLine", async () => {
    const { p } = setupScroll();
    const cb = vi.fn();
    p.onScroll(cb);
    p.scrollToLine(9);
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).not.toHaveBeenCalled();
    p.dom.scrollTop = 145;
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).toHaveBeenCalledWith(6);
  });
});
