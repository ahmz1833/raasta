import { afterEach, describe, expect, it } from "vitest";
import { EditorState } from "prosemirror-state";
import type { MdxComponentSpec } from "@raasta/core";
import { buildSlashItems, filterSlashItems, isSafeUrl } from "../index.js";
import { computePlacement } from "../popover.js";
import { doc, makeCtx, makeView, p, type TestView } from "./harness.js";
import { schema } from "../../schema.js";

let tv: TestView | null = null;
afterEach(() => {
  tv?.destroy();
  tv = null;
});

const components: MdxComponentSpec[] = [
  { name: "Video", kind: "flow", hasChildren: false, label: { en: "Video", fa: "ویدیو" } },
  { name: "Secret", kind: "flow", hasChildren: false, hidden: true },
];

function items(opts = {}, comps = components) {
  const h = makeCtx(opts, comps);
  const state = EditorState.create({ schema, doc: doc(p()) });
  return { list: buildSlashItems(h.ctx, state), h, state };
}
const ids = (list: { id: string }[]) => list.map((i) => i.id);

describe("slash filtering", () => {
  it("matches labels and keywords in both locales", () => {
    const { list } = items({ locale: "en" });
    expect(ids(filterSlashItems(list, "h1"))[0]).toBe("heading1");
    expect(ids(filterSlashItems(list, "تیتر"))).toContain("heading1");
    expect(ids(filterSlashItems(list, "جدول"))[0]).toBe("table");
    expect(ids(filterSlashItems(list, "table"))[0]).toBe("table");
    expect(ids(filterSlashItems(list, "ویدیو"))).toEqual(["component:Video"]);
    // Arabic yeh/kaf spellings and missing ZWNJ still match.
    expect(ids(filterSlashItems(list, "نقلقول"))).toContain("blockquote");
    expect(ids(filterSlashItems(list, "فهرست شماره"))[0]).toBe("orderedList");
  });

  it("respects feature flags, hidden components and plain-Markdown format", () => {
    let { list } = items({ features: { math: false, gfmTables: false } });
    expect(ids(list)).not.toContain("mathBlock");
    expect(ids(list)).not.toContain("table");
    expect(ids(list)).not.toContain("component:Secret");
    expect(ids(list)).toContain("component:Video");
    expect(ids(list)).toContain("mermaid");
    expect(ids(items({ features: { mermaid: false } }).list)).not.toContain("mermaid");
    expect(ids(items({ features: { codeBlocks: false } }).list)).not.toContain("mermaid");

    ({ list } = items({ features: { customJsx: false } }));
    expect(ids(list).some((i) => i.startsWith("component:"))).toBe(false);

    const md = makeCtx({}, components);
    md.setOptions({ format: "md" } as never);
    const state = EditorState.create({ schema, doc: doc(p()) });
    expect(ids(buildSlashItems(md.ctx, state)).some((i) => i.startsWith("component:"))).toBe(false);
  });

  it("includes extension slash commands", () => {
    const { list } = items({
      extensions: { slashCommands: [{ id: "sig", label: { en: "Signature", fa: "امضا" }, keywords: ["sign"], markdown: "-- me" }] },
    });
    expect(ids(filterSlashItems(list, "امضا"))).toEqual(["sig"]);
    expect(ids(filterSlashItems(list, "sign"))[0]).toBe("sig");
  });
});

describe("slash menu UI", () => {
  it("inserts an editable starter diagram with /mermaid", () => {
    const v = (tv = makeView(doc(p()), { cursor: 1 }));
    v.type("/mermaid");
    expect(v.press("Enter")).toBe(true);
    const block = v.view.state.doc.firstChild!;
    expect(block.type.name).toBe("code_block");
    expect(block.attrs.lang).toBe("mermaid");
    expect(block.textContent).toBe("graph TD\n  A[Start] --> B[End]");
    expect(v.view.state.selection.$from.parent).toBe(block);
  });

  it("opens on / at block start, filters, runs with Enter and removes the query", () => {
    const v = (tv = makeView(doc(p()), { cursor: 1 }));
    v.type("/");
    const menu = v.view.dom.parentElement!.querySelector(".rst-slash-menu") as HTMLElement;
    expect(menu.hidden).toBe(false);
    expect(menu.getAttribute("role")).toBe("listbox");
    v.type("h2");
    const options = menu.querySelectorAll("[role=option]");
    expect(options[0]!.getAttribute("data-slash-id")).toBe("heading2");
    expect(options[0]!.getAttribute("aria-selected")).toBe("true");
    expect(v.press("Enter")).toBe(true);
    expect(v.view.state.doc.firstChild!.type.name).toBe("heading");
    expect(v.text()).toBe("");
    expect(menu.hidden).toBe(true);
  });

  it("does not open mid-word and closes on Escape", () => {
    const v = (tv = makeView(doc(p("and")), { cursor: 4 }));
    v.type("/");
    expect(v.view.dom.parentElement!.querySelector(".rst-slash-menu:not([hidden])")).toBeNull();
    v.type(" /");
    const menu = v.view.dom.parentElement!.querySelector(".rst-slash-menu") as HTMLElement;
    expect(menu.hidden).toBe(false);
    v.press("Escape");
    expect(menu.hidden).toBe(true);
    expect(v.text()).toBe("and/ /");
  });

  it("is disabled by chrome.slashMenu", () => {
    const v = (tv = makeView(doc(p()), { cursor: 1, options: { chrome: { slashMenu: false } } }));
    v.type("/");
    expect(v.view.dom.parentElement!.querySelector(".rst-slash-menu:not([hidden])")).toBeNull();
  });
});

describe("helpers", () => {
  it("URL guard", () => {
    expect(isSafeUrl("https://a.ir")).toBe(true);
    expect(isSafeUrl("/rel/path")).toBe(true);
    expect(isSafeUrl("#anchor")).toBe(true);
    expect(isSafeUrl("mailto:a@b.c")).toBe(true);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl(" JaVa\tScRiPt:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,x")).toBe(false);
    expect(isSafeUrl("data:image/png;base64,AA", { image: true })).toBe(true);
  });

  it("placement flips and stays inside the boundary, RTL-aware", () => {
    const boundary = { left: 0, right: 400, top: 0, bottom: 300 };
    const anchor = { left: 300, right: 302, top: 280, bottom: 290 };
    const ltr = computePlacement(anchor, { width: 200, height: 100 }, { side: "bottom", align: "start", dir: "ltr", boundary });
    expect(ltr.side).toBe("top");
    expect(ltr.x + 200).toBeLessThanOrEqual(400);
    const rtl = computePlacement(anchor, { width: 200, height: 100 }, { side: "bottom", align: "start", dir: "rtl", boundary });
    expect(rtl.x).toBe(102);
  });
});
