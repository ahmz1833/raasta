import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { buildCommand, componentMarkup, insertZwnj } from "../src/commands.js";
import { activeCommands } from "../src/selection.js";
import { apply, env, mkState, show } from "./helpers.js";
import type { CommandId } from "@raasta/core";

function run(doc: string, command: CommandId, args?: unknown, features = {}): string {
  const s = mkState(doc, features);
  return show(apply(s, buildCommand(s, command, args, env(features))));
}

describe("inline marks", () => {
  it("wraps a selection and keeps it selected", () => {
    expect(run("سلام ‸دنیا‸ خوب", "bold")).toBe("سلام **‸دنیا‸** خوب");
    expect(run("a ‸b‸ c", "strike")).toBe("a ~~‸b‸~~ c");
    expect(run("a ‸x+1‸ c", "inlineMath")).toBe("a $‸x+1‸$ c");
  });
  it("keeps surrounding whitespace outside the delimiters", () => {
    expect(run("a‸ کتاب ‸b", "bold")).toBe("a **‸کتاب‸** b");
  });
  it("unwraps when the cursor or selection is inside the mark", () => {
    expect(run("x **کت‸اب** y", "bold")).toBe("x کت‸اب y");
    expect(run("x **‸کتاب‸** y", "bold")).toBe("x ‸کتاب‸ y");
    expect(run("x `co‸de` y", "code")).toBe("x co‸de y");
  });
  it("inserts paired markers at an empty cursor", () => {
    expect(run("a ‸ b", "italic")).toBe("a *‸* b");
    expect(run("‸", "code")).toBe("`‸`");
  });
  it("toggles italic inside bold without touching the bold markers", () => {
    expect(run("**a ‸b‸ c**", "italic")).toBe("**a *‸b‸* c**");
  });
  it("chooses a longer fence for code containing backticks", () => {
    expect(run("‸a`b‸", "code")).toBe("``‸a`b‸``");
  });
  it("wraps each line of a multi-line selection separately", () => {
    expect(run("‸- یک\n- دو‸", "bold")).toBe("‸- **یک**\n- **دو‸**");
  });
  it("works next to ZWNJ and Persian punctuation", () => {
    expect(run("‸کتاب‸‌ها، خوب", "bold")).toBe("**‸کتاب‸**‌ها، خوب");
  });
});

describe("links and images", () => {
  it("wraps text in a link and selects the URL placeholder", () => {
    expect(run("بخوانید ‸اینجا‸", "link")).toBe("بخوانید [اینجا](‸https://‸)");
    expect(run("‸a‸", "link", { href: "https://x.com" })).toBe("[a](https://x.com)‸");
  });
  it("removes a link when invoked inside one", () => {
    expect(run("[سا‸یت](https://x.com) ok", "link")).toBe("‸سایت‸ ok");
  });
  it("inserts images from args", () => {
    expect(run("‸", "image", { src: "a b.png", alt: "تصویر" })).toBe("![تصویر](<a b.png>)‸");
    expect(run("‸", "image")).toBe("![](‸url‸)");
  });
});

describe("block prefixes", () => {
  it("toggles headings and switches levels", () => {
    expect(run("سلام‸", "heading", { level: 2 })).toBe("## سلام‸");
    expect(run("## سلام‸", "heading", { level: 2 })).toBe("سلام‸");
    expect(run("# سلام‸", "heading", { level: 3 })).toBe("### سلام‸");
    expect(run("> # نقل‸", "paragraph")).toBe("> نقل‸");
  });
  it("toggles list kinds per line", () => {
    expect(run("‸یک\nدو‸", "bulletList")).toBe("- ‸یک\n- دو‸");
    expect(run("‸- یک\n- دو‸", "bulletList")).toBe("‸یک\nدو‸");
    expect(run("‸- یک\n- دو‸", "orderedList")).toBe("‸1. یک\n2. دو‸");
    expect(run("1. a\n‸b", "orderedList")).toBe("1. a\n2. ‸b");
    expect(run("- a‸", "taskList")).toBe("- [ ] a‸");
    expect(run("- [x] a‸", "taskList")).toBe("a‸");
  });
  it("toggles blockquotes", () => {
    expect(run("‸a\n\nb‸", "blockquote")).toBe("> ‸a\n>\n> b‸");
    expect(run("‸> a\n> b‸", "blockquote")).toBe("‸a\nb‸");
  });
  it("creates, retypes and removes callouts", () => {
    expect(run("‸", "callout", { kind: "warning" })).toBe("> [!warning] ‸");
    expect(run("متن‸", "callout")).toBe("> [!note]\n> متن‸");
    expect(run("> [!note]\n> متن‸", "callout", { kind: "tip" })).toBe("> [!tip]\n> متن‸");
    expect(run("> [!note]\n> متن‸", "callout", { kind: "note" })).toBe("متن‸");
  });
});

describe("fenced blocks", () => {
  it("inserts an empty fence with the cursor inside", () => {
    expect(run("para\n‸", "codeBlock", { lang: "ts" })).toBe("para\n\n```ts\n‸\n```");
    expect(run("‸", "mathBlock")).toBe("$$\n‸\n$$");
  });
  it("wraps selected lines, longer than any inner fence", () => {
    expect(run("‸a\n```x```‸", "codeBlock")).toBe("````\n‸a\n```x```‸\n````");
  });
  it("unwraps a fence around the cursor and changes language when asked", () => {
    expect(run("```js\nco‸de\n```", "codeBlock")).toBe("co‸de");
    expect(run("```js\nco‸de\n```", "codeBlock", { lang: "ts" })).toBe("```ts\nco‸de\n```");
    expect(run("$$\nx‸\n$$", "mathBlock")).toBe("x‸");
  });
});

describe("inserted blocks", () => {
  it("separates blocks from paragraphs with blank lines", () => {
    expect(run("متن‸", "hr")).toBe("متن\n\n---‸");
    expect(run("a\n‸\nb", "hr")).toBe("a\n\n---‸\n\nb");
  });
  it("builds a GFM table and selects the first header", () => {
    expect(run("‸", "table", { rows: 1, cols: 2 })).toBe("| ‸Header 1‸ | Header 2 |\n| -------- | -------- |\n|          |          |");
  });
  it("respects feature flags", () => {
    const s = mkState("‸");
    expect(buildCommand(s, "table", undefined, env({ gfmTables: false }))).toBeNull();
    expect(buildCommand(s, "inlineMath", undefined, env({ math: false }))).toBeNull();
  });
  it("inserts and locates front matter", () => {
    expect(run("# a‸", "frontmatter")).toBe("---\n‸\n---\n\n# a");
    expect(run("---\nx: 1\n---\n\ntext‸", "frontmatter")).toBe("---\n‸x: 1\n---\n\ntext");
  });
});

describe("components", () => {
  it("fills required props and children from the registry spec", () => {
    expect(run("‸", "component", { name: "Callout" })).toBe('<Callout type="info">\n‸\n</Callout>');
    expect(run("‸", "component", { name: "Video", props: { src: "a.mp4", width: 3 } })).toBe(
      '<Video src="a.mp4" width={3} />‸',
    );
    expect(run("نو ‸تازه‸", "component", { name: "Badge", props: { tone: "red" } })).toBe('نو <Badge tone="red">‸تازه‸</Badge>');
  });
  it("quotes attribute values without escapes", () => {
    const m = componentMarkup(env().registry, "Video", { src: 'a"b', autoplay: true, title: `x'"y` });
    expect(m.text).toBe(`<Video src='a"b' autoplay title={"x'\\"y"} />`);
  });
  it("refuses unknown components when they are disallowed", () => {
    const s = mkState("‸");
    expect(buildCommand(s, "component", { name: "Nope" }, env({ unknownComponents: false }))).toBeNull();
  });
});

describe("misc", () => {
  it("inserts ZWNJ, replacing the selection", () => {
    const s = mkState("می‸ ‸روم");
    expect(show(apply(s, insertZwnj(s)))).toBe("می‌‸روم");
  });
  it("clears inline formatting", () => {
    expect(run("‸**a** *b* [c](u) `d`‸", "clearFormatting")).toBe("‸a b c d‸");
    expect(run("x **a‸b** y", "clearFormatting")).toBe("x a‸b y");
  });
});

describe("table operations", () => {
  const t = "| a | b |\n| --- | :-: |\n| 1 | 2‸ |";
  it("adds and deletes rows and columns", () => {
    expect(run(t, "addRowAfter")).toBe("| a | b |\n| --- | :-: |\n| 1 | 2 |\n|  | ‸ |");
    expect(run(t, "addColumnAfter")).toBe("| a | b |  |\n| --- | :-: | --- |\n| 1 | 2 | ‸ |");
    expect(run(t, "deleteColumn")).toBe("| a |\n| --- |\n| ‸1 |");
    expect(run(t, "deleteRow")).toBe("| a | ‸b |\n| --- | :-: |");
    expect(run(t, "alignColumn", { align: "right" })).toBe("| a | b |\n| --- | ---: |\n| 1 | ‸2 |");
    expect(run("x\n\n" + t, "deleteTable")).toBe("x\n\n‸");
  });
  it("keeps escaped pipes inside one cell", () => {
    expect(run("| a \\| b | `c\\|d` |\n| - | - |\n| 1 | 2‸ |", "deleteRow")).toBe("| a \\| b | ‸`c\\|d` |\n| - | - |");
  });
});

describe("active state", () => {
  it("reports inline marks, headings, lists and components", () => {
    const at = (doc: string) => activeCommands(mkState(doc));
    expect(at("## **x‸y**")).toMatchObject({ heading: 2, bold: true });
    expect(at("- [ ] ta‸sk")).toMatchObject({ taskList: true });
    expect(at("1. a‸")).toMatchObject({ orderedList: true });
    expect(at("> [!tip]\n> a‸")).toMatchObject({ blockquote: true, callout: "tip" });
    expect(at('<Callout type="info">‸')).toMatchObject({ component: "Callout" });
    expect(at("plain‸")).toMatchObject({ paragraph: true });
    expect(at("```\nx‸\n```").codeBlock).toBe(true);
  });
});

it("state helper sanity", () => {
  expect(EditorState.create({ doc: "a" }).doc.length).toBe(1);
});
