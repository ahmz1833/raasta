import type { DocumentFormat, EditorMode, EditorPresetName } from "@raasta/core";

export interface LabFeatureState {
  inputRules: boolean;
  smartPairs: boolean;
  math: boolean;
  mermaid: boolean;
  gfmTables: boolean;
  callouts: boolean;
  rawHtml: boolean;
  customJsx: boolean;
  zwnjShortcuts: boolean;
  showInvisibles: boolean;
  normalizePersianOnPaste: boolean;
  scrollSync: boolean;
  justifyParagraphs: boolean;
  sourceLineNumbers: boolean;
  sourceActiveLine: boolean;
  sourceWordWrap: boolean;
  sourceMonospace: boolean;
  readOnly: boolean;
}

export interface LabChromeState {
  bubbleMenu: boolean;
  slashMenu: boolean;
  statusBar: boolean;
  blockHandles: boolean;
  outline: boolean;
}

export interface LabState {
  sample: string;
  value: string | null;
  preset: EditorPresetName;
  mode: EditorMode;
  format: DocumentFormat;
  width: string;
  showOutput: boolean;
  showPreview: boolean;
  features: LabFeatureState;
  chrome: LabChromeState;
}

export const DEFAULT_LAB_STATE: LabState = {
  sample: "welcome",
  value: null,
  preset: "cms",
  mode: "wysiwyg",
  format: "mdx",
  width: "full",
  showOutput: false,
  showPreview: true,
  features: {
    inputRules: true,
    smartPairs: true,
    math: true,
    mermaid: true,
    gfmTables: true,
    callouts: true,
    rawHtml: true,
    customJsx: true,
    zwnjShortcuts: true,
    showInvisibles: false,
    normalizePersianOnPaste: false,
    scrollSync: true,
    justifyParagraphs: false,
    sourceLineNumbers: true,
    sourceActiveLine: true,
    sourceWordWrap: true,
    sourceMonospace: true,
    readOnly: false,
  },
  chrome: {
    bubbleMenu: true,
    slashMenu: true,
    statusBar: true,
    blockHandles: false,
    outline: false,
  },
};

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function compress(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (typeof CompressionStream === "undefined") {
    return "u." + toBase64Url(data);
  }
  try {
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    void writer.write(data);
    void writer.close();
    const out = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    return "z." + toBase64Url(out);
  } catch {
    return "u." + toBase64Url(data);
  }
}

async function decompress(encoded: string): Promise<string | null> {
  try {
    if (encoded.startsWith("u.")) {
      return new TextDecoder().decode(fromBase64Url(encoded.slice(2)));
    }
    if (encoded.startsWith("z.") && typeof DecompressionStream !== "undefined") {
      const bytes = fromBase64Url(encoded.slice(2));
      const ds = new DecompressionStream("deflate-raw");
      const writer = ds.writable.getWriter();
      void writer.write(new Uint8Array(bytes));
      void writer.close();
      return await new Response(ds.readable).text();
    }
    return null;
  } catch {
    return null;
  }
}

export async function encodeLabState(state: LabState): Promise<string> {
  const payload = JSON.stringify(state);
  return compress(payload);
}

export async function decodeLabHash(hash: string): Promise<Partial<LabState> | null> {
  const clean = hash.replace(/^#/, "");
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  const raw = params.get("s");
  if (!raw) return null;
  const json = await decompress(raw);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as Partial<LabState>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
