import init, { TypstCompilerBuilder } from "@myriaddreamin/typst-ts-web-compiler";
import { pageLabel, type ExportSource, type PdfOptions, type PdfArtifact } from "./index.js";
import { fontChoices, fontUrls } from "./fonts.js";
import { pageNumberLanguage } from "./language.js";
import { sourceStyle } from "./source.js";
import { prepareDocument } from "./document.js";
import { template } from "./template.js";

let ready: Promise<unknown> | undefined;
const fonts = new Map<string, Promise<Uint8Array>>();
function loadFont(url: string, name: string) {
  let pending = fonts.get(url);
  if (!pending) {
    pending = fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error("Cannot load " + name);
        return new Uint8Array(await response.arrayBuffer());
      })
      .catch((error) => {
        fonts.delete(url);
        throw error;
      });
    fonts.set(url, pending);
  }
  return pending;
}

export async function renderPdf(source: ExportSource, options: PdfOptions): Promise<PdfArtifact> {
  const warnings = new Set<string>();
  const style = {
    paper: options.paper ?? "a4",
    landscape: options.landscape ?? false,
    margin: options.margin ?? 48,
    ...sourceStyle(source, options),
  };
  const value = source.editor.getValue();
  if (style.pageNumbers.enabled && style.pageNumbers.language === "auto") {
    style.pageNumbers.language = pageNumberLanguage(value, source.editor.getOptions().contentLanguage);
  }
  const prepared = prepareDocument(source, value, options, style, warnings);
  const available = fontChoices(source);
  const names = (["font", "latinFont", "codeFont"] as const).map((key) => {
    const choices: readonly string[] = available[key];
    if (!choices.includes(style[key])) {
      warnings.add(`Using ${choices[0]} for ${style[key]}.`);
      style[key] = choices[0]!;
    }
    return style[key];
  });
  ready ??= init({ module_or_path: new URL("../assets/compiler.wasm", import.meta.url) }).catch((error) => {
    ready = undefined;
    throw error;
  });
  const [, files, { body, data, tokens, images }] = await Promise.all([
    ready,
    Promise.all(names.flatMap((name) => fontUrls(source, name).map((url) => loadFont(url, name)))),
    prepared,
  ]);
  const builder = new TypstCompilerBuilder();
  builder.set_dummy_access_model();
  for (const file of files) await builder.add_raw_font(file);
  const compiler = await builder.build();
  try {
    function map(name: string, value: unknown) {
      compiler.map_shadow("/" + name + ".json", new TextEncoder().encode(JSON.stringify(value)));
    }
    images.forEach(({ name, bytes }) => compiler.map_shadow("/" + name, bytes));
    map("style", style);
    map("text", data);
    map("tokens", tokens);
    map("numbers", []);
    compiler.add_source("/main.typ", template + body);
    const pages = JSON.parse(compiler.query("/main.typ", null, "metadata", "value"))[0] as number;
    if (!Number.isSafeInteger(pages) || pages < 1) throw new Error("Could not determine page count.");
    if (style.pageNumbers.enabled)
      map(
        "numbers",
        Array.from({ length: pages }, (_, i) => pageLabel(i + 1, pages, style.pageNumbers)),
      );
    const { result, diagnostics } = compiler.compile("/main.typ", null, "pdf", 1);
    if (!result) throw new Error("Could not lay out the document. " + JSON.stringify(diagnostics));
    return { bytes: result, pages, warnings: [...warnings] };
  } finally {
    compiler.free();
  }
}
