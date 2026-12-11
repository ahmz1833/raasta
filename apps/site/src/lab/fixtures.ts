import type { DocumentFormat } from "@raasta/core";
import { fixtures } from "../../../../fixtures/index";
import { WELCOME_DOC } from "../demo/docs";

const rawGlob = import.meta.glob<string>("../../../../fixtures/*.{mdx,md}", {
  query: "?raw",
  import: "default",
});

export interface SampleItem {
  id: string;
  title: string;
  format: DocumentFormat;
  load(): Promise<string>;
}

function findLoader(id: string, format: DocumentFormat): (() => Promise<string>) | undefined {
  const suffix = `/${id}.${format}`;
  const key = Object.keys(rawGlob).find((k) => k.endsWith(suffix));
  return key ? rawGlob[key] : undefined;
}

export const SAMPLES: SampleItem[] = [
  {
    id: "welcome",
    title: "Welcome",
    format: "mdx",
    load: async () => WELCOME_DOC,
  },
  ...fixtures.map((f) => ({
    id: f.id,
    title: f.title,
    format: f.format,
    async load() {
      const loader = findLoader(f.id, f.format);
      if (!loader) return WELCOME_DOC;
      return loader();
    },
  })),
];

export function getSample(id: string): SampleItem | undefined {
  return SAMPLES.find((s) => s.id === id);
}
