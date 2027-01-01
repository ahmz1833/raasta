export const fontChoices = {
  font: ["Vazirmatn", "Estedad", "Parastoo"],
  latinFont: ["Inter", "Source Serif 4"],
  codeFont: ["JetBrains Mono", "Fira Code"],
} as const;

export const fontUrls: Record<string, URL> = {
  Vazirmatn: new URL("../assets/vazirmatn.ttf", import.meta.url),
  Estedad: new URL("../assets/estedad.ttf", import.meta.url),
  Parastoo: new URL("../assets/parastoo.ttf", import.meta.url),
  Inter: new URL("../assets/inter.ttf", import.meta.url),
  "Source Serif 4": new URL("../assets/source-serif-4.ttf", import.meta.url),
  "JetBrains Mono": new URL("../assets/jetbrains-mono.ttf", import.meta.url),
  "Fira Code": new URL("../assets/fira-code.ttf", import.meta.url),
};
