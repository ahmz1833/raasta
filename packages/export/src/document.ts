import { pipelineOptionsFrom } from "@raasta/core";
import { findHeading, toHast } from "@raasta/renderer";
import { diagram } from "./graphics.js";
import { equation } from "./math.js";
import type { ExportSource, ExportStyle, PdfOptions } from "./index.js";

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
  const tree = toHast(value, {
    pipeline: pipelineOptionsFrom(settings),
    theme: style.mode,
    locale,
    dir,
    components,
    contentLanguage,
    wrapper: false,
    math: features.math,
    mermaid: features.mermaid,
  });
  const headings = tree.children.filter((el): el is Element => el.type === "element" && /^h[1-6]$/.test(el.tagName));
  const images: Uint8Array[] = [];
  const files = new Map<number, string>();
  const graphics = new Map<Node, string>();
  const strings: string[] = [];
  const literal = (value: string) => `d.at(${strings.push(value) - 1})`;
  function find(node: Node, name: string): Element | undefined {
    if (node.type !== "element") return;
    if (node.tagName === name) return node;
    for (const child of node.children) {
      const result = find(child, name);
      if (result) return result;
    }
  }
  async function collect(node: Node) {
    if (node.type !== "element") return;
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
        const image = math ? await equation(source, display, style) : await diagram(source, style);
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
    for (const child of node.children) await collect(child);
  }
  for (const child of tree.children) await collect(child);
  const render = (node: Node): string => {
    if (node.type === "text")
      return node.value.trim() || node.value === " " ? `#text(${literal(node.value.replace(/\r?\n/g, " "))})` : "";
    if (node.type !== "element") return "";
    if (graphics.has(node)) return graphics.get(node)!;
    const { tagName: tag, properties: p, children } = node;
    const rtl = p.dir === "rtl";
    const directed = (body: string) =>
      `#[\n#set align(${rtl ? "right" : "left"})\n#set text(dir: ${rtl ? "rtl" : "ltr"})\n${body}]\n`;
    const content = () => children.map(render).join("");
    const classes = Array.isArray(p.className) ? p.className : [];
    if (classes.includes("rst-code-header")) return "";
    if (classes.includes("rst-callout")) return `#section(m.callout)[${content()}]\n`;

    if (/^h[1-6]$/.test(tag)) {
      const id = headings.indexOf(node);
      const jump = options.breakBeforeHeadings && tag === "h1" && id > 0 ? "#pagebreak(weak: true)\n" : "";
      return jump + directed(`#heading(level: ${tag[1]})[${content()}]${id >= 0 ? `<h${id}>` : ""}`);
    }
    if (tag === "a") {
      const href = String(p.href ?? "");
      if (/^https?:\/\//i.test(href)) return `#link(${literal(href)})[${content()}]`;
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
        return `#codeblock(${literal(plain(node).trimEnd())})\n`;
      case "code":
        return `#mono(${literal(plain(node))})`;
      case "ol":
      case "ul": {
        const items = children.filter((child): child is Element => child.type === "element" && child.tagName === "li");
        const start = Number(p.start ?? 1);
        const persian = /^fa(?:-|$)/i.test(contentLanguage || locale);
        const digits = new Intl.NumberFormat("fa", { useGrouping: false });
        const width = tag === "ol" ? Math.max(String(start).length, String(start + items.length - 1).length) : 1;
        const rows = items.map((item, index) => {
          const rtl = item.properties.dir === "rtl";
          const number = start + index;
          const text = rtl && persian ? digits.format(number) : String(number);
          const marker = tag === "ol" ? text + "." : "•";
          return `#listrow(${rtl}, ${literal(marker)}, ${width})[${render(item)}]`;
        });
        return `#section(m.list)[${rows.join("\n")}]\n`;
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
    strings,
    images: images.map((bytes, i) => ({ name: files.get(i) ?? i + ".png", bytes })),
  };
}
