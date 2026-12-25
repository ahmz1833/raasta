import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import motion from "./Settings.module.css";
import { Label } from "@/components/ui/label";
import { BUILT_IN_FONTS, type BuiltInFontId } from "./fontCatalog";
import { translations } from "./i18n";
import {
  DEFAULT_STACKS,
  fontFamily,
  fontName,
  loadFont,
  readStacks,
  updateStack,
  type FontEntry,
  type StackKind,
} from "./fontPreferences";
import styles from "./Fonts.module.css";

type Lang = keyof typeof translations;
const BUILT_IN_IDS = Object.keys(BUILT_IN_FONTS) as BuiltInFontId[];
const MAX_FONT_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXT = /\.(woff2|woff|ttf)$/i;

export function useFonts(lang: Lang) {
  const stacks = useLiveQuery(() => readStacks().catch(() => DEFAULT_STACKS), []);
  const [loaded, setLoaded] = useState(new Set<string>());
  const pending = useRef(new Map<string, Promise<FontFace[]>>());
  const registered = useRef(new Map<string, FontFace[]>());

  useEffect(() => {
    if (!stacks) return;
    let cancelled = false;
    const entries = new Map([...stacks.normal, ...stacks.mono].map((entry) => [entry.id, entry]));
    const requests = pending.current;
    const faces = registered.current;

    for (const id of requests.keys()) {
      if (!entries.has(id)) requests.delete(id);
    }
    for (const [id, entry] of entries) {
      if (faces.has(id) || requests.has(id)) continue;
      requests.set(
        id,
        loadFont(entry).catch(() => []),
      );
    }
    void Promise.all(Array.from(requests, async ([id, request]) => [id, await request] as const)).then((results) => {
      if (cancelled) return;
      for (const [id, old] of faces) {
        if (entries.has(id)) continue;
        for (const face of old) document.fonts.delete(face);
        faces.delete(id);
      }
      for (const [id, next] of results) {
        requests.delete(id);
        if (!next.length || faces.has(id)) continue;
        for (const face of next) document.fonts.add(face);
        faces.set(id, next);
      }
      setLoaded(new Set(faces.keys()));
    });
    return () => {
      cancelled = true;
    };
  }, [stacks]);

  useEffect(() => {
    const faces = registered.current;
    const requests = pending.current;
    return () => {
      for (const group of faces.values()) {
        for (const face of group) document.fonts.delete(face);
      }
      faces.clear();
      requests.clear();
    };
  }, []);

  const normal = fontFamily("normal", stacks?.normal ?? [], loaded);
  const mono = fontFamily("mono", stacks?.mono ?? [], loaded);
  const copy = translations[lang].fonts;
  return {
    family: normal,
    mono,
    panel: (
      <div className="flex min-w-0 flex-col gap-4 font-sans text-[13px] leading-[1.45] text-foreground">
        <p className="m-0 text-xs leading-relaxed text-muted-foreground">{copy.intro}</p>
        <StackSettings kind="normal" entries={stacks?.normal} family={normal} lang={lang} />
        <StackSettings kind="mono" entries={stacks?.mono} family={mono} lang={lang} />
        <details className={`${styles.disclosure} text-xs text-muted-foreground`}>
          <summary
            className={`${styles.disclosureSummary} inline-flex cursor-pointer items-center gap-1 rounded py-0.5 transition-colors duration-150 select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring/70`}
          >
            <ChevronDown className={`${styles.disclosureChevron} size-3.5 shrink-0`} aria-hidden="true" />
            <span>{copy.licenses}</span>
          </summary>
          <ul className={`${styles.disclosureList} m-0 mt-1.5 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 ps-4.5`}>
            {Object.values(BUILT_IN_FONTS).map(({ name, license }) => (
              <li key={name}>
                <a
                  className="underline decoration-border underline-offset-2 transition-colors duration-150 hover:text-foreground hover:decoration-foreground"
                  href={license}
                  download={license.startsWith("https:") ? undefined : `${name} OFL.txt`}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </div>
    ),
  };
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function StackSettings({
  kind,
  entries,
  family,
  lang,
}: {
  kind: StackKind;
  entries: FontEntry[] | undefined;
  family: string;
  lang: Lang;
}) {
  const copy = translations[lang].fonts;
  const id = useId();
  const [builtIn, setBuiltIn] = useState<BuiltInFontId | "">("");
  const [installed, setInstalled] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string }>();
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const prevTopsRef = useRef(new Map<string, number>());
  const disabled = busy || !entries;
  const available = BUILT_IN_IDS.filter((font) => !entries?.some((entry) => entry.id === font));

  useLayoutEffect(() => {
    const next = new Map<string, number>();
    const reduced = prefersReducedMotion();
    for (const [id, row] of rowRefs.current) {
      const top = row.offsetTop;
      next.set(id, top);
      const previous = prevTopsRef.current.get(id);
      if (!reduced && previous !== undefined && previous !== top) {
        row.animate([{ transform: `translateY(${previous - top}px)` }, { transform: "none" }], {
          duration: 220,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        });
      }
    }
    prevTopsRef.current = next;
  }, [entries]);

  async function save(change: (entries: FontEntry[]) => FontEntry[], prepare?: () => Promise<string | void>) {
    setBusy(true);
    setStatus(undefined);
    try {
      const error = await prepare?.();
      if (error) {
        setStatus({ error: true, text: error });
        return;
      }
      await updateStack(kind, change);
      setStatus({ error: false, text: copy.saved });
    } catch {
      setStatus({ error: true, text: copy.errStorage });
    } finally {
      setBusy(false);
    }
  }

  function add(entry: FontEntry, errorText: string, onReady?: () => void) {
    return save(
      (current) => (current.some((font) => font.id === entry.id) ? current : [entry, ...current]),
      async () => {
        try {
          await loadFont(entry);
          onReady?.();
        } catch {
          return errorText;
        }
      },
    );
  }

  async function upload(file: File) {
    if (!ALLOWED_EXT.test(file.name)) {
      setStatus({ error: true, text: copy.errExt });
      return;
    }
    if (file.size > MAX_FONT_BYTES) {
      setStatus({ error: true, text: copy.errSize });
      return;
    }
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      const name = file.name.replace(ALLOWED_EXT, "") || file.name;
      await add({ id: crypto.randomUUID(), source: "upload", name, data }, copy.errLoadFile);
    } catch {
      setStatus({ error: true, text: copy.errLoadFile });
    } finally {
      setBusy(false);
    }
  }

  function move(fontId: string, offset: -1 | 1) {
    return save((current) => {
      const from = current.findIndex((font) => font.id === fontId);
      const to = from + offset;
      const entry = current[from];
      if (!entry || to < 0 || to >= current.length) return current;
      const next = [...current];
      next.splice(from, 1);
      if (entry) next.splice(to, 0, entry);
      return next;
    });
  }

  return (
    <section
      aria-labelledby={`${id}-label`}
      className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-solid border-border bg-muted p-4 max-[500px]:p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${id}-label`} className="m-0 text-[13px] font-semibold text-foreground">
          {copy.stacks[kind]}
        </h3>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          className="h-7 gap-1.5 rounded-md px-2 text-xs text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.96]"
          onClick={() => {
            void save(() => DEFAULT_STACKS[kind]);
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {copy.reset}
        </Button>
      </div>
      {entries?.length ? (
        <ol role="list" className="relative m-0 flex min-w-0 list-none flex-col gap-1.5 p-0">
          {entries.map((entry, index) => {
            const name = fontName(entry);
            return (
              <li
                key={entry.id}
                data-rank={index + 1}
                ref={(el) => {
                  if (el) rowRefs.current.set(entry.id, el);
                  else rowRefs.current.delete(entry.id);
                }}
                className={`${styles.fontItem} flex min-w-0 items-center gap-2.5 rounded-lg border border-solid border-border bg-background py-2 ps-2.5 pe-1.5 hover:border-subtle/80`}
              >
                <span
                  aria-hidden="true"
                  className={`${styles.rankBadge} flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-medium tabular-nums ${
                    index === 0 ? "bg-accent-soft text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div
                    className="truncate text-[12.5px] leading-tight font-medium text-foreground"
                    dir="auto"
                    title={name}
                  >
                    {name}
                  </div>
                  <div className="text-[11px] leading-tight text-muted-foreground">{copy.sources[entry.source]}</div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={copy.moveUp(name)}
                    title={copy.moveUp(name)}
                    disabled={disabled || index === 0}
                    className="size-7 rounded-md border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.94] disabled:opacity-35"
                    onClick={() => void move(entry.id, -1)}
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={copy.moveDown(name)}
                    title={copy.moveDown(name)}
                    disabled={disabled || index === entries.length - 1}
                    className="size-7 rounded-md border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.94] disabled:opacity-35"
                    onClick={() => void move(entry.id, 1)}
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </Button>
                  <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={copy.remove(name)}
                    title={copy.remove(name)}
                    disabled={disabled}
                    className={`${styles.dangerAction} size-7 rounded-md border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 active:scale-[0.94]`}
                    onClick={() => void save((current) => current.filter((font) => font.id !== entry.id))}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        entries && (
          <p className="m-0 rounded-lg border border-dashed border-border bg-background/60 px-3 py-3 text-center text-xs text-muted-foreground">
            {copy.empty}
          </p>
        )
      )}

      <div className="flex flex-col gap-3 border-t border-solid border-border/80 pt-3.5">
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (builtIn) void add({ id: builtIn, source: "built-in" }, copy.errDownload, () => setBuiltIn(""));
          }}
        >
          <Label htmlFor={`${id}-built-in`} className="text-xs font-medium text-muted-foreground">
            {copy.builtIn}
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={available.find((font) => font === builtIn) ?? ""}
              onValueChange={(value) => setBuiltIn(value as BuiltInFontId | "")}
              disabled={disabled || !available.length}
            >
              <SelectTrigger
                id={`${id}-built-in`}
                size="sm"
                className={`${motion.selectChevronAnimated} min-w-0 flex-1 bg-background text-xs`}
              >
                <SelectValue placeholder={copy.chooseBuiltIn} />
              </SelectTrigger>
              <SelectContent className="max-h-[min(18rem,var(--radix-select-content-available-height))]">
                {available.map((font) => (
                  <SelectItem key={font} value={font}>
                    {BUILT_IN_FONTS[font].name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="submit"
              size="sm"
              className="h-8 shrink-0 text-xs transition-[color,background-color,opacity,transform] duration-150 active:scale-[0.97]"
              disabled={disabled || !available.some((font) => font === builtIn)}
            >
              {copy.addBuiltIn}
            </Button>
          </div>
        </form>
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            const name = installed.trim();
            if (name)
              void add({ id: crypto.randomUUID(), source: "installed", name }, copy.errNotFound(name), () =>
                setInstalled(""),
              );
          }}
        >
          <Label htmlFor={`${id}-installed`} className="text-xs font-medium text-muted-foreground">
            {copy.installed}
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`${id}-installed`}
              dir="auto"
              className="h-8 min-w-0 flex-1 bg-background text-xs"
              placeholder={copy.installedPlaceholder}
              value={installed}
              disabled={disabled}
              onChange={(event) => setInstalled(event.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              className="h-8 shrink-0 text-xs transition-[color,background-color,opacity,transform] duration-150 active:scale-[0.97]"
              disabled={disabled || !installed.trim()}
            >
              {copy.addInstalled}
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <input
            id={`${id}-file`}
            type="file"
            accept=".woff2,.woff,.ttf"
            className={styles.fileInput}
            disabled={disabled}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          <label
            htmlFor={`${id}-file`}
            className={`${styles.uploadLabel} inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-solid border-border bg-background px-3 text-xs font-medium text-foreground hover:border-subtle hover:bg-accent`}
          >
            <Upload className="size-3.5" aria-hidden="true" />
            {copy.upload}
          </label>
          <span className="text-[11px] text-muted-foreground">{copy.hint}</span>
        </div>
      </div>

      {status && (
        <p
          role={status.error ? "alert" : "status"}
          className={`${styles.statusMessage} m-0 flex items-center gap-1.5 text-xs ${
            status.error ? styles.errorText : "text-primary"
          }`}
        >
          {status.error ? (
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          {status.text}
        </p>
      )}
      <div className="flex flex-col gap-1 rounded-lg border border-solid border-border bg-background px-3 py-2.5">
        <span className="text-[11px] font-medium text-muted-foreground">{copy.preview}</span>
        <p className="m-0 break-words text-[13.5px] leading-relaxed text-foreground" style={{ fontFamily: family }}>
          {copy.sample}
        </p>
      </div>
    </section>
  );
}
