const rows = (data) =>
  Array.from({ length: 80 }, (_, i) => [`R${String(i + 1).padStart(3, "0")}`, ...data.row.slice(1)]);

async function typst(data, font) {
  const { default: init, TypstCompilerBuilder } = await import("/typst.mjs");
  await init({ module_or_path: "/typst.wasm" });
  const builder = new TypstCompilerBuilder();
  builder.set_dummy_access_model();
  await builder.add_raw_font(font);
  const compiler = await builder.build();
  const { title, paragraphs, url, code, header } = data;
  const document = { title, paragraphs, url, code, header, rows: rows(data) };
  compiler.map_shadow("/data.json", new TextEncoder().encode(JSON.stringify(document)));
  for (const name of ["math", "diagram"]) {
    compiler.map_shadow(`/${name}.png`, Uint8Array.fromBase64(data[name]));
  }
  return (breakBefore) => {
    compiler.add_source(
      "/main.typ",
      `
      #let d = json("data.json")
      #set page(paper: "a5", margin: 36pt, numbering: "1")
      #set text(font: "Vazirmatn", size: 12pt)
      #align(right)[#set text(lang: "fa"); #heading(d.title)]
      #for p in d.paragraphs {
        align(if p.rtl { right } else { left }, text(dir: if p.rtl { rtl } else { ltr }, p.text))
      }
      #link(d.url, "Documentation") / #link(<rows>, "Rows")
      #block(fill: rgb("#edf3f6"), inset: 7pt, width: 100%, text(d.code))
      #image("math.png", width: 100%)
      #image("diagram.png", width: 100%)
      ${breakBefore ? "#pagebreak()" : ""}
      #heading(level: 2)[Rows] <rows>
      #context {
        let pos = query(<rows>).first().location().position()
        metadata((page: pos.page, x: pos.x.pt(), y: pos.y.pt()))
      }
      #table(columns: (1fr, 2fr, 2fr),table.header(..d.header), ..d.rows.flatten())
    `,
    );
    const { result, diagnostics } = compiler.compile("/main.typ", null, "pdf", 1);
    if (!result) throw new Error(JSON.stringify(diagnostics));
    const [position] = JSON.parse(compiler.query("/main.typ", null, "metadata", "value"));
    return { bytes: result, position };
  };
}

async function pdfmake(data, font) {
  const script = document.createElement("script");
  script.src = "/pdfmake.js";
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  const pdf = window.pdfMake;
  pdf.addVirtualFileSystem({ "vazir.ttf": font.toBase64() });
  pdf.addFonts({ Vazirmatn: { normal: "vazir.ttf" } });
  return async (breakBefore) => {
    let position;
    const definition = {
      pageSize: "A5",
      pageMargins: 36,
      defaultStyle: { font: "Vazirmatn", fontSize: 12 },
      footer: (page) => ({ text: String(page), alignment: "center" }),
      pageBreakBefore({ id, startPosition }) {
        if (id === "rows") position = { page: startPosition.pageNumber, x: startPosition.left, y: startPosition.top };
        return false;
      },
      content: [
        { text: data.title, fontSize: 18, alignment: "right" },
        ...data.paragraphs.map(({ rtl, text }) => ({ text, alignment: rtl ? "right" : "left", margin: [0, 5] })),
        { text: [{ text: "Documentation", link: data.url }, " / ", { text: "Rows", linkToDestination: "rows" }] },
        { text: data.code, margin: [0, 10], background: "#edf3f6" },
        { image: "data:image/png;base64," + data.math, width: 347 },
        { image: "data:image/png;base64," + data.diagram, width: 347, pageBreak: breakBefore ? "after" : undefined },
        { text: "Rows", fontSize: 16, id: "rows" },
        { table: { widths: ["*", "*", "*"], headerRows: 1, body: [[...data.header], ...rows(data)] } },
      ],
    };
    const bytes = new Uint8Array(await pdf.createPdf(definition).getBuffer());
    return { bytes, position };
  };
}

export async function generate(engine, data) {
  const start = performance.now();
  const font = new Uint8Array(await (await fetch("/font.ttf")).arrayBuffer());
  const compile = await (engine === "typst" ? typst : pdfmake)(data, font);
  const ready = performance.now();
  const before = await compile(false);
  const changed = performance.now();
  const after = await compile(true);
  const stop = performance.now();
  return {
    before,
    after,
    timing: { init: ready - start, first: changed - ready, update: stop - changed },
  };
}
