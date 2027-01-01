import type { ExportSource } from "./index.js";

const builtIn: Record<string, URL[]> = {
  Vazirmatn: [
    new URL("../assets/vazirmatn.ttf", import.meta.url),
    new URL("../assets/vazirmatn-Bold.ttf", import.meta.url),
  ],
  Estedad: [new URL("../assets/estedad.ttf", import.meta.url)],
  Parastoo: [
    new URL("../assets/parastoo.ttf", import.meta.url),
    new URL("../assets/parastoo-Bold.ttf", import.meta.url),
  ],
  IRANSansX: [
    new URL("../assets/iransansx.ttf", import.meta.url),
    new URL("../assets/iransansx-Bold.ttf", import.meta.url),
  ],
  Inter: [new URL("../assets/inter.ttf", import.meta.url), new URL("../assets/inter-Bold.ttf", import.meta.url)],
  Roboto: [new URL("../assets/roboto.ttf", import.meta.url)],
  "Open Sans": [new URL("../assets/open-sans.ttf", import.meta.url)],
  "Source Serif 4": [new URL("../assets/source-serif-4.ttf", import.meta.url)],
  "JetBrains Mono": [new URL("../assets/jetbrains-mono.ttf", import.meta.url)],
  "Fira Code": [new URL("../assets/fira-code.ttf", import.meta.url)],
  "Vazir Code": [new URL("../assets/vazir-code.ttf", import.meta.url)],
};

export function fontChoices(source: ExportSource) {
  return {
    font: ["Vazirmatn", "Estedad", "Parastoo", "IRANSansX", ...(source.fonts ?? []).map((f) => f.family)],
    latinFont: ["Inter", "Source Serif 4", "Roboto", "Open Sans"],
    codeFont: ["JetBrains Mono", "Fira Code", "Vazir Code"],
  };
}

export function fontUrls(source: ExportSource, family: string): string[] {
  const local = source.fonts?.find((f) => f.family === family);
  return local
    ? local.urls.map((url) => new URL(url, source.editor.root.ownerDocument.baseURI).href)
    : builtIn[family]!.map((url) => url.href);
}
