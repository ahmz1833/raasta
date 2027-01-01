import Dexie, { type EntityTable } from "dexie";
import { BUILT_IN_FONTS, LEGACY_LATIN_RANGE, PERSIAN_RANGE, type BuiltInFontId } from "./fontCatalog";

export type StackKind = "normal" | "mono";

type CustomFont = { id: string; name: string; unicodeRange?: string } & (
  { source: "installed" } | { source: "upload"; data: ArrayBuffer }
);
export type FontEntry = { id: BuiltInFontId; source: "built-in" } | CustomFont;
export type FontStacks = Record<StackKind, FontEntry[]>;

interface LegacyFont {
  script: "en" | "fa";
  mode: "installed" | "upload";
  name: string;
  data?: ArrayBuffer;
}

interface StoredStack {
  kind: StackKind;
  entries: FontEntry[];
}

interface BuiltInFace {
  weight: string;
  style: string;
  unicodeRange: string;
  data: ArrayBuffer;
}

interface StoredBuiltIn {
  version?: string;
  id: BuiltInFontId;
  faces: BuiltInFace[];
}

export const DEFAULT_STACKS: FontStacks = {
  normal: [
    { id: "inter", source: "built-in" },
    { id: "vazirmatn", source: "built-in" },
  ],
  mono: [{ id: "vazir-code", source: "built-in" }],
};

const FALLBACKS: Record<StackKind, string> = {
  normal: 'system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif',
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

const db = new Dexie("raasta-fonts") as Dexie & {
  fonts: EntityTable<LegacyFont, "script">;
  stacks: EntityTable<StoredStack, "kind">;
  builtIns: EntityTable<StoredBuiltIn, "id">;
};
db.version(1).stores({ fonts: "script" });
db.version(2)
  .stores({ stacks: "kind", builtIns: "id" })
  .upgrade(async (tx) => {
    const legacy: LegacyFont[] = await tx.table("fonts").toArray();
    if (!legacy.length) return;

    const entries = DEFAULT_STACKS.normal.map((fallback, index): FontEntry => {
      const script = index === 0 ? "en" : "fa";
      const entry = legacy.find((font) => font.script === script);
      if (!entry) return fallback;
      const id = `legacy-${script}`;
      const unicodeRange = script === "en" ? LEGACY_LATIN_RANGE : PERSIAN_RANGE;
      if (entry.mode === "installed") {
        return { id, source: "installed", name: entry.name, unicodeRange };
      }
      return entry.data ? { id, source: "upload", name: entry.name, unicodeRange, data: entry.data } : fallback;
    });
    await tx.table("stacks").put({ kind: "normal", entries });
    await tx.table("fonts").clear();
  });

export async function readStacks(): Promise<FontStacks> {
  const rows = await db.stacks.toArray();
  const stacks = { ...DEFAULT_STACKS };
  for (const { kind, entries } of rows) stacks[kind] = entries;
  return stacks;
}

export function updateStack(kind: StackKind, change: (entries: FontEntry[]) => FontEntry[]) {
  return db.transaction("rw", db.stacks, async () => {
    const row = await db.stacks.get(kind);
    await db.stacks.put({ kind, entries: change(row?.entries ?? DEFAULT_STACKS[kind]) });
  });
}

export function fontName(entry: FontEntry) {
  return entry.source === "built-in" ? BUILT_IN_FONTS[entry.id].name : entry.name;
}

function familyName(id: string) {
  return `raasta-font-${id}`;
}

export function fontFamily(kind: StackKind, entries: FontEntry[], loaded: Set<string>) {
  const families = entries.filter(({ id }) => loaded.has(id)).map(({ id }) => familyName(id));
  return [...families, FALLBACKS[kind]].join(", ");
}

const pendingBuiltIns = new Map<BuiltInFontId, Promise<FontFace[]>>();

function decodeBuiltIn(id: BuiltInFontId, faces: BuiltInFace[]) {
  return Promise.all(
    faces.map(({ data, ...descriptors }) =>
      new FontFace(familyName(id), data, { ...descriptors, display: "swap" }).load(),
    ),
  );
}

async function loadBuiltIn(id: BuiltInFontId): Promise<FontFace[]> {
  const cached = await db.builtIns.get(id);
  // Keep old offline copies usable until the standard Parastoo faces can be downloaded.
  const version = id === "parastoo" ? "2.0.1" : undefined;
  if (cached && cached.version === version) return decodeBuiltIn(id, cached.faces);

  try {
    const faces = await Promise.all(
      BUILT_IN_FONTS[id].faces.map(async ({ url, ...descriptors }) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Could not download ${url}`);
        return { ...descriptors, data: await response.arrayBuffer() };
      }),
    );
    const decoded = await decodeBuiltIn(id, faces);
    await db.builtIns.put({ id, faces, version });
    return decoded;
  } catch (error) {
    if (cached) return decodeBuiltIn(id, cached.faces);
    throw error;
  }
}

export async function loadFont(entry: FontEntry): Promise<FontFace[]> {
  if (entry.source === "built-in") {
    let pending = pendingBuiltIns.get(entry.id);
    if (!pending) {
      pending = loadBuiltIn(entry.id).finally(() => pendingBuiltIns.delete(entry.id));
      pendingBuiltIns.set(entry.id, pending);
    }
    return pending;
  }

  const source = entry.source === "upload" ? entry.data : `local("${CSS.escape(entry.name)}")`;
  return [
    await new FontFace(familyName(entry.id), source, {
      unicodeRange: entry.unicodeRange,
      weight: "100 900",
      display: "swap",
    }).load(),
  ];
}
