import { detectDirection, pipelineOptionsFrom } from "@raasta/core";
import { calloutAppearance, findHeading, isSafeUrl, toHast } from "@raasta/renderer";
import { measureCodeTokens, type CodeRun } from "./code.js";
import { diagram } from "./graphics.js";
import { equation } from "./math.js";
import type { ExportSource, ExportStyle, PdfComponent, PdfComponentSpec, PdfOptions } from "./index.js";

type Node = ReturnType<typeof toHast>["children"][number];
type Element = Extract<Node, { type: "element" }>;

function plain(node: Node): string {
  return node.type === "text" ? node.value : node.type === "element" ? node.children.map(plain).join("") : "";
}

export async function prepareDocument(
  source: ExportSource,
  value: string,
  options: PdfOptions,
  style: ExportStyle,
  warnings: Set<string>,
) {
  const { editor } = source;
  const settings = editor.getOptions();
  const { locale, dir, components, features, contentLanguage } = settings;
  const justify =
    options.justifyParagraphs === "follow" ? features.justifyParagraphs : (options.justifyParagraphs ?? true);
  const layouts = new Map<Element, PdfComponent>();
  const tree = toHast(
    value,
    {
      pipeline: pipelineOptionsFrom(settings),
      theme: style.mode,
      locale,
      dir,
      components,
      contentLanguage,
      wrapper: false,
      math: features.math,
      mermaid: features.mermaid,
    },
    (element, spec, props) => {
      const layout = (spec as Partial<PdfComponentSpec>).pdf;
      if (!layout) return false;
      try {
        layouts.set(element, layout(props));
      } catch {
        warnings.add("Could not format " + spec.name + ". Showing its contents.");
      }
      return true;
    },
  );
  const notes = new Map<string, { number: number; item: Element }>();
  const endnotes = tree.children.find(
    (node): node is Element =>
      node.type === "element" && node.tagName === "section" && node.properties.dataFootnotes === true,
  );
  if (endnotes) {
    for (const item of find(endnotes, "ol")?.children ?? []) {
      if (item.type !== "element" || item.tagName !== "li" || !item.properties.id) continue;
      notes.set("#" + item.properties.id, { number: notes.size + 1, item });
    }
  }
  let reference = 0;
  let inNote = false;
  const headings = tree.children.filter((el): el is Element => el.type === "element" && /^h[1-6]$/.test(el.tagName));
  const images: Uint8Array[] = [];
  const files = new Map<number, string>();
  const graphics = new Map<Node, string>();
  const figures = new Map<Element, Element>();
  const data: (string | CodeRun[])[] = [];
  const literal = (value: string | CodeRun[]) => `d.at(${data.push(value) - 1})`;
  const tokens = new Set<string>();
  function codeRuns(pre: Element): CodeRun[] {
    const code = pre.children[0];
    const parts =
      code?.type === "element" && code.tagName === "code" && pre.children.length === 1 ? code.children : pre.children;
    return parts.map((part, i) => {
      const classes = part.type === "element" ? part.properties.className : undefined;
      const token = Array.isArray(classes) ? classes.filter((c) => String(c).startsWith("tok-")).join(" ") : "";
      if (token) tokens.add(token);
      const text = plain(part);
      return { token, text: i === parts.length - 1 ? text.replace(/\n$/, "") : text };
    });
  }
  function find(node: Node, name: string): Element | undefined {
    if (node.type !== "element") return;
    if (node.tagName === name) return node;
    for (const child of node.children) {
      const result = find(child, name);
      if (result) return result;
    }
  }
  const listDepth = new Map<Element, number>();
  async function collect(node: Node, depth = 0) {
    if (node.type !== "element") return;
    if (node.tagName === "ol" || node.tagName === "ul") listDepth.set(node, depth++);
    const layout = layouts.get(node);
    if (layout?.kind === "figure" && layout.src && isSafeUrl(layout.src, "image")) {
      const image: Element = {
        type: "element",
        tagName: "img",
        properties: { src: layout.src, alt: layout.caption ?? "" },
        children: [],
      };
      await collect(image);
      figures.set(node, image);
    }
    const classes = node.properties.className;
    const mermaid = !!node.properties.dataRstMermaidId;
    const math = Array.isArray(classes) && classes.includes("rst-math");
    const annotation = math ? find(node, "annotation") : undefined;
    if (math && !annotation) {
      warnings.add("Equation unavailable. Showing TeX.");
      graphics.set(node, `#mono(${literal(plain(node))})`);
      return;
    }
    if (node.tagName === "img") {
      const src = String(node.properties.src ?? "");
      const alt = String(node.properties.alt || "[Image]");
      try {
        const file = source.resolveImage ? await source.resolveImage(src) : undefined;
        let bytes = file;
        if (!bytes && /^data:image\/(?:png|jpeg);base64,/i.test(src))
          bytes = Uint8Array.from(atob(src.split(",")[1]!), (ch) => ch.charCodeAt(0));
        const ext =
          bytes?.[0] === 137 && bytes[1] === 80 ? "png" : bytes?.[0] === 255 && bytes[1] === 216 ? "jpg" : undefined;
        if (bytes && ext) {
          const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
          const width = bitmap.width * 0.75;
          bitmap.close();
          const index = images.push(bytes) - 1;
          const name = index + "." + ext;
          files.set(index, name);
          graphics.set(
            node,
            `#layout(size => image("${name}",width:calc.min(size.width,${width}pt),alt:${literal(alt)}))`,
          );
        }
      } catch {
        warnings.add("An image could not be decoded.");
      }
      return;
    }
    if (mermaid || math) {
      const display = mermaid || node.tagName === "div";
      const source = plain(annotation ?? node);
      try {
        const image = math
          ? await equation(source, display, style)
          : await diagram(source, style, settings.mermaidStyle);
        const file = images.push(image.bytes) - 1;
        const figure = `image("${file}.png",width: calc.min(size.width,${image.width}pt),alt:${literal(source)})`;
        graphics.set(
          node,
          display
            ? `#section(m.${mermaid ? "diagram" : "math"}, align(center,layout(size => ${figure}))${mermaid ? ", fill:rgb(s.tint)" : ""})\n`
            : `#box(baseline: ${"descent" in image ? image.descent : 0}pt, image("${file}.png",width:${image.width}pt,alt:${literal(source)}))`,
        );
      } catch {
        warnings.add(mermaid ? "Diagram unavailable. Showing Mermaid source." : "Equation unavailable. Showing TeX.");
        graphics.set(node, `#mono(${literal(source)})`);
      }
      return;
    }
    for (const child of node.children) await collect(child, depth);
  }
  for (const child of tree.children) await collect(child);
  const render = (node: Node): string => {
    if (node.type === "text")
      return node.value.trim() || node.value === " " ? `#text(${literal(node.value.replace(/\r?\n/g, " "))})` : "";
    if (node.type !== "element" || (node === endnotes && notes.size)) return "";
    if (graphics.has(node)) return graphics.get(node)!;
    const { tagName: tag, properties: p, children } = node;
    const rtl = p.dir === "rtl";
    const directed = (body: string) =>
      `#[\n#set align(${rtl ? "right" : "left"})\n#set text(dir: ${rtl ? "rtl" : "ltr"})\n${body}]\n`;
    const content = () => children.map(render).join("");
    const classes = Array.isArray(p.className) ? p.className : [];
    const component = layouts.get(node);
    if (component) {
      const body = content();
      const title = "caption" in component ? component.caption : "title" in component ? component.title : "";
      const titleRtl = (detectDirection(title ?? "") ?? p.dir) === "rtl";
      const label = literal(title ?? "");
      switch (component.kind) {
        case "panel": {
          const blocks = children.filter((child): child is Element => child.type === "element");
          const spacing = (tag?: string) =>
            tag === "p"
              ? "m.paragraph"
              : tag === "ul" || tag === "ol"
                ? "m.list"
                : tag === "pre"
                  ? "m.code"
                  : "m.component";
          const before = blocks.length && !title ? spacing(blocks[0]?.tagName) + ".before" : "0";
          const after = blocks.length ? spacing(blocks.at(-1)?.tagName) + ".after" : "0";
          return directed(
            `#panel(${label},${titleRtl},${literal(component.accent ?? style.accent)},${literal(component.icon ?? "")},${component.edge === "top"},${rtl},${before},${after})[${body}]`,
          );
        }
        case "badge":
          return `#badge(${literal(component.color)},${rtl})[${body}]`;
        case "group":
          return directed(`#groupbox(${label})[${body}]`);
        case "video": {
          const url = /^https?:\/\//i.test(component.src) ? component.src : "";
          return directed(`#poster(${label},${titleRtl},${literal(url)})`);
        }
        case "figure": {
          const image = figures.get(node);
          const media = image && graphics.get(image);
          if (!media) warnings.add("An unavailable figure is represented by its caption and source.");
          const url = /^https?:\/\//i.test(component.src) ? component.src : "";
          return directed(`#figurebox(${label},${titleRtl},${literal(url)},[${media ?? ""}])[${body}]`);
        }
      }
    }
    if (classes.includes("rst-code-header")) return "";
    if (classes.includes("rst-callout")) {
      const [title, body] = children;
      if (title?.type === "element" && body?.type === "element" && children.length === 2) {
        const { variant, svg } = calloutAppearance(String(p.dataCallout));
        const accent = style.layout?.callout.colors[variant] ?? style.accent;
        const icon = svg.replace("stroke='black'", `stroke='${accent}'`);
        return directed(
          `#callout(${literal(plain(title))},${title.properties.dir === "rtl"},${rtl},${literal(accent)},${literal(icon)})[${render(body)}]`,
        );
      }
    }

    if (/^h[1-6]$/.test(tag)) {
      const id = headings.indexOf(node);
      const jump = options.breakBeforeHeadings && tag === "h1" && id > 0 ? "#pagebreak(weak: true)\n" : "";
      return jump + directed(`#heading(level: ${tag[1]})[${content()}]${id >= 0 ? `<h${id}>` : ""}`);
    }
    if (tag === "a") {
      const href = String(p.href ?? "");
      if (p.dataFootnoteBackref !== undefined && inNote) return "";
      const note = p.dataFootnoteRef ? notes.get(href) : undefined;
      if (note && !inNote) {
        inNote = true;
        const body = render(note.item);
        inNote = false;
        const rtl = note.item.properties.dir === "rtl";
        const label = new Intl.NumberFormat(rtl ? "fa" : "en", { useGrouping: false }).format(note.number);
        return `#cite-note(${literal(label)}, ${++reference}, ${rtl})[${body.trim()}]`;
      }
      if (/^(?:https?:\/\/|mailto:|tel:)/i.test(href) && isSafeUrl(href)) {
        const label = p.dir === "ltr" ? `#text(dir:ltr)[${content()}]` : content();
        return `#link(${literal(href)})[${label}]`;
      }
      if (href.startsWith("#")) {
        const target = findHeading(headings, href, plain);
        if (target) return `#link(<h${headings.indexOf(target)}>)[${content()}]`;
      }
      return content();
    }
    if (tag === "table") {
      const rows = children
        .flatMap((c) => (c.type === "element" && c.tagName === "tr" ? [c] : c.type === "element" ? c.children : []))
        .filter((c): c is Element => c.type === "element" && c.tagName === "tr")
        .map((r) => r.children.filter((c): c is Element => c.type === "element" && ["td", "th"].includes(c.tagName)));
      const columns = rows[0]?.length;
      if (!columns) return "";
      const head = rows[0]![0]!.tagName === "th";
      const body = rows.map((r, i) => {
        const cells = r
          .map(
            (cell) =>
              `[\n#set text(dir: ${cell.properties.dir === "rtl" ? "rtl" : "ltr"})\n${cell.children.map(render).join("")}]`,
          )
          .join(",");
        return head && i === 0 ? `table.header(${cells})` : cells;
      });
      return `#gridtable(${columns}, ${head}, ${body.join(",")})\n`;
    }
    switch (tag) {
      case "p":
        if (inNote) return content() + "\n\n";
        return directed(`#prose[\n${justify ? "#set par(justify:true)\n" : ""}${content()}]`);
      case "em":
        return `#emph[${content()}]`;
      case "strong":
        return `#strong[${content()}]`;
      case "del":
        return `#strike[${content()}]`;
      case "br":
        return "#linebreak()\n";
      case "hr":
        return "#section(m.divider,line(length:100%,stroke:0.75pt + rgb(s.grid.color)))\n";
      case "blockquote":
        return `#section(m.quote)[${content()}]\n`;
      case "pre":
        return `#codeblock(${literal(codeRuns(node))})\n`;
      case "kbd":
        return `\u200e#inlinecode(${literal(plain(node))})\u200e`;
      case "code":
        return `#inlinecode(${literal(plain(node))})`;
      case "ol":
      case "ul": {
        const depth = listDepth.get(node) ?? 0;
        const items = children.filter((child): child is Element => child.type === "element" && child.tagName === "li");
        const start = Number(p.start ?? 1);
        const persian = /^fa(?:-|$)/i.test(contentLanguage || locale);
        const digits = new Intl.NumberFormat("fa", { useGrouping: false });
        const width = tag === "ol" ? Math.max(String(start).length, String(start + items.length - 1).length) : 1;
        const rows = items.map((item, index) => {
          const rtl = item.properties.dir === "rtl";
          const number = start + index;
          const text = rtl && persian ? digits.format(number) : String(number);
          const first = item.children.find((child) => child.type === "element");
          const control = first?.type === "element" && first.tagName === "p" ? first.children[0] : first;
          const task =
            control?.type === "element" && control.tagName === "input" && control.properties.type === "checkbox";
          const marker = task
            ? `taskmark(${!!control.properties.checked})`
            : tag === "ol"
              ? `text(fill: marker-color, ${literal(text + ".")})`
              : `bullet(${depth})`;
          return `#listrow(${rtl}, ${marker}, ${width})[${render(item)}]`;
        });
        return `#section(${depth ? "m.nested" : "m.list"})[${rows.join("\n")}]\n`;
      }
      case "img":
        warnings.add("Images are represented by alternative text.");
        return `#text(${literal(String(p.alt || "[Image]"))})`;
      default:
        return content();
    }
  };
  return {
    body: tree.children.map(render).join(""),
    data,
    tokens: measureCodeTokens(source, style.mode, tokens),
    images: images.map((bytes, i) => ({ name: files.get(i) ?? i + ".png", bytes })),
  };
}
