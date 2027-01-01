// Keep measurements relative to the body so export font-size changes scale the whole page.
export interface BlockStyle {
  before: number;
  after: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  scale: number;
  lineHeight: number;
  rule: number;
  ruleColor: string;
}

export function measureLayout(root: HTMLElement, color: (value: string) => string, lineSpacing: number) {
  const doc = root.ownerDocument;
  const view = doc.defaultView!;
  const visual = root.classList.contains("ProseMirror");
  const sample = root.cloneNode(false) as HTMLElement;
  sample.removeAttribute("id");
  sample.removeAttribute("contenteditable");
  sample.inert = true;
  sample.style.cssText += ";position:fixed;inset:0;visibility:hidden;overflow:hidden;pointer-events:none";
  sample.style.setProperty("--rst-line-spacing", String(lineSpacing));
  const add = (tag: string, classes = "", parent = sample) => {
    const el = doc.createElement(tag);
    el.className = classes;
    parent.append(el);
    return el;
  };
  // First and last blocks have zero outer margins. Probe interior siblings for reusable spacing.
  add("div");
  const headings = Array.from({ length: 6 }, (_, i) => add("h" + (i + 1)));
  const paragraph = add("p");
  const code = add("div", visual ? "rst-island" : "rst-code-block");
  const pre = visual ? add("div", "rst-island-preview", code) : add("pre", "", code);
  const math = add("div", visual ? "rst-island" : "rst-math rst-math-display");
  const diagram = add("div", visual ? "rst-island" : "rst-mermaid");
  const table = add("div", visual ? "tableWrapper" : "rst-table-frame");
  const row = add("tr", "", add("tbody", "", add("table", "", table)));
  const cell = add("td", "", row);
  const header = add("th", "", row);
  const list = add("ul");
  add("li", "", list);
  const item = add("li", "", list);
  add("span", "", item);
  const nested = add("ul", "", item);
  const child = add("li", "", nested);
  const grandchild = add("li", "", add("ul", "", child));
  const component = add("div", "rst-component");
  const quote = add("blockquote");
  const callout = add("div", "rst-callout");
  const title = add("div", "rst-callout-title", callout);
  const variants = ["note", "tip", "warning", "danger", "important", "quote", "question"].map((kind) => {
    const panel = add("div", "rst-callout");
    panel.dataset.callout = kind;
    return panel;
  });
  const divider = add("hr");
  add("div");
  root.after(sample);
  try {
    const base = parseFloat(view.getComputedStyle(root).fontSize);
    const em = (px: string) => parseFloat(px) / base || 0;
    function measure(outer: HTMLElement, inner = outer): BlockStyle {
      const box = view.getComputedStyle(outer);
      const css = view.getComputedStyle(inner);
      return {
        before: em(box.marginTop),
        after: em(box.marginBottom),
        top: em(css.paddingTop),
        bottom: em(css.paddingBottom),
        left: em(css.paddingLeft),
        right: em(css.paddingRight),
        scale: em(css.fontSize),
        lineHeight: parseFloat(css.lineHeight) / parseFloat(css.fontSize) || 1.2,
        rule: em(box.borderBottomWidth),
        ruleColor: color(box.borderBottomColor),
      };
    }
    return {
      lineHeight: parseFloat(view.getComputedStyle(sample).lineHeight) / base || 1.9 * lineSpacing,
      headings: headings.map((el) => measure(el)),
      paragraph: measure(paragraph),
      code: measure(code, pre),
      math: measure(math, visual ? add("div", "rst-island-preview", math) : math),
      diagram: measure(diagram, visual ? add("div", "rst-island-preview", diagram) : diagram),
      table: measure(table),
      cell: measure(cell),
      header: measure(header),
      component: measure(component),
      list: measure(list),
      nested: measure(nested),
      markers: [item, child, grandchild].map((el) => view.getComputedStyle(el).listStyleType),
      markerColor: color(view.getComputedStyle(item, "::marker").color),
      indentation: em(view.getComputedStyle(item).marginInlineStart),
      item: measure(item),
      quote: measure(quote),
      callout: {
        ...measure(callout),
        edge: em(view.getComputedStyle(callout).borderInlineStartWidth),
        radius: em(view.getComputedStyle(callout).borderTopLeftRadius),
        gap: em(view.getComputedStyle(title).marginBottom),
        colors: Object.fromEntries(
          variants.map((el) => [el.dataset.callout!, color(view.getComputedStyle(el).borderInlineStartColor)]),
        ),
      },
      divider: measure(divider),
    };
  } finally {
    sample.remove();
  }
}
