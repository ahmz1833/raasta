import mark from "../public/mark.svg?raw";
import motion from "./Settings.module.css";
import { translations } from "./i18n";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import { Check, Monitor, Moon, Pencil, Plus, Sun, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import styles from "./Themes.module.css";

export type ThemeLang = "en" | "fa";
export type ThemeMode = "system" | "light" | "dark";
export type ThemeBase = "light" | "dark";

interface ThemeColors {
  canvas: string;
  sidebarBg: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  line: string;
  hover: string;
  surface: string;
  codeBg: string;
  green: string;
  greenSoft: string;
  onAccent: string;
}

interface ThemePreset {
  id: string;
  name: keyof typeof translations.en.presets;
  base: ThemeBase;
  colors: ThemeColors;
}

interface CustomTheme {
  id: string;
  name: string;
  base: ThemeBase;
  colors: ThemeColors;
}

interface ThemeState {
  mode: ThemeMode;
  lightId: string;
  darkId: string;
  custom: CustomTheme[];
}

const STORAGE_KEY = "raasta-notes:theme:v1";
const HEX_RE = /^#[0-9a-f]{6}$/i;

const COLOR_KEYS: (keyof ThemeColors)[] = [
  "canvas",
  "sidebarBg",
  "surface",
  "codeBg",
  "line",
  "hover",
  "ink",
  "inkMuted",
  "inkSubtle",
  "green",
  "greenSoft",
  "onAccent",
];

const PRESETS: ThemePreset[] = [
  {
    id: "default-light",
    name: "Raasta Light",
    base: "light",
    colors: {
      canvas: "#ffffff",
      sidebarBg: "#f7f8f5",
      ink: "#1e2824",
      inkMuted: "#5d6a64",
      inkSubtle: "#86918b",
      line: "#e9ebe7",
      hover: "#f1f3ef",
      surface: "#f7f8f5",
      codeBg: "#f4f5f2",
      green: "#215c4e",
      greenSoft: "#edf4f1",
      onAccent: "#ffffff",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    base: "light",
    colors: {
      canvas: "#fdf6e3",
      sidebarBg: "#f3ecda",
      ink: "#586e75",
      inkMuted: "#657b83",
      inkSubtle: "#93a1a1",
      line: "#dfd7c2",
      hover: "#e6dfcb",
      surface: "#eee8d5",
      codeBg: "#eee8d5",
      green: "#268bd2",
      greenSoft: "#e6eff0",
      onAccent: "#fdf6e3",
    },
  },
  {
    id: "catppuccin-latte",
    name: "Catppuccin Latte",
    base: "light",
    colors: {
      canvas: "#eff1f5",
      sidebarBg: "#e6e9ef",
      ink: "#4c4f69",
      inkMuted: "#6c6f85",
      inkSubtle: "#8c8fa1",
      line: "#ccd0da",
      hover: "#dce0e8",
      surface: "#e6e9ef",
      codeBg: "#e6e9ef",
      green: "#8839ef",
      greenSoft: "#e6ddf6",
      onAccent: "#ffffff",
    },
  },
  {
    id: "rose-pine-dawn",
    name: "Rosé Pine Dawn",
    base: "light",
    colors: {
      canvas: "#faf4ed",
      sidebarBg: "#f2e9e1",
      ink: "#575279",
      inkMuted: "#797593",
      inkSubtle: "#9893a5",
      line: "#dfdad9",
      hover: "#ebe2da",
      surface: "#fffaf3",
      codeBg: "#f2e9e1",
      green: "#b4637a",
      greenSoft: "#f2e3e6",
      onAccent: "#faf4ed",
    },
  },
  {
    id: "default-dark",
    name: "Raasta Dark",
    base: "dark",
    colors: {
      canvas: "#181c1a",
      sidebarBg: "#121614",
      ink: "#e3ebe6",
      inkMuted: "#9aa8a0",
      inkSubtle: "#6c7a72",
      line: "#2a322e",
      hover: "#232a26",
      surface: "#1f2522",
      codeBg: "#141917",
      green: "#4eb092",
      greenSoft: "#1e352e",
      onAccent: "#0e1a16",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    base: "dark",
    colors: {
      canvas: "#282a36",
      sidebarBg: "#21222c",
      ink: "#f8f8f2",
      inkMuted: "#b7b9cb",
      inkSubtle: "#7981a3",
      line: "#3d4051",
      hover: "#353848",
      surface: "#303341",
      codeBg: "#21222c",
      green: "#bd93f9",
      greenSoft: "#3b3354",
      onAccent: "#1b1c24",
    },
  },
  {
    id: "nord",
    name: "Nord",
    base: "dark",
    colors: {
      canvas: "#2e3440",
      sidebarBg: "#272c36",
      ink: "#eceff4",
      inkMuted: "#b6c0d1",
      inkSubtle: "#7f8a9e",
      line: "#3e4556",
      hover: "#3b4252",
      surface: "#353b49",
      codeBg: "#272c36",
      green: "#88c0d0",
      greenSoft: "#2f4552",
      onAccent: "#1e242c",
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    base: "dark",
    colors: {
      canvas: "#002b36",
      sidebarBg: "#00232c",
      ink: "#93a1a1",
      inkMuted: "#839496",
      inkSubtle: "#586e75",
      line: "#124350",
      hover: "#0c3e4b",
      surface: "#073642",
      codeBg: "#00232c",
      green: "#2aa198",
      greenSoft: "#0b3f44",
      onAccent: "#002028",
    },
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    base: "dark",
    colors: {
      canvas: "#1e1e2e",
      sidebarBg: "#181825",
      ink: "#cdd6f4",
      inkMuted: "#a6adc8",
      inkSubtle: "#6c7086",
      line: "#313244",
      hover: "#2c2c40",
      surface: "#252538",
      codeBg: "#181825",
      green: "#cba6f7",
      greenSoft: "#342b47",
      onAccent: "#181825",
    },
  },
  {
    id: "gruvbox-dark",
    name: "Gruvbox Dark",
    base: "dark",
    colors: {
      canvas: "#282828",
      sidebarBg: "#1d2021",
      ink: "#ebdbb2",
      inkMuted: "#bdae93",
      inkSubtle: "#928374",
      line: "#3c3836",
      hover: "#3c3836",
      surface: "#32302f",
      codeBg: "#1d2021",
      green: "#b8bb26",
      greenSoft: "#3b3d24",
      onAccent: "#1d2021",
    },
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    base: "dark",
    colors: {
      canvas: "#1a1b26",
      sidebarBg: "#16161e",
      ink: "#c0caf5",
      inkMuted: "#9aa5ce",
      inkSubtle: "#565f89",
      line: "#292e42",
      hover: "#292e42",
      surface: "#24283b",
      codeBg: "#16161e",
      green: "#7aa2f7",
      greenSoft: "#283457",
      onAccent: "#15161e",
    },
  },
  {
    id: "gruber-darker",
    name: "Gruber Darker",
    base: "dark",
    colors: {
      canvas: "#181818",
      sidebarBg: "#121212",
      ink: "#e4e4ef",
      inkMuted: "#b8b8c8",
      inkSubtle: "#73737c",
      line: "#353535",
      hover: "#282828",
      surface: "#282828",
      codeBg: "#101010",
      green: "#ffdd33",
      greenSoft: "#3b3519",
      onAccent: "#181818",
    },
  },
];

const DEFAULT_LIGHT = PRESETS.find((p) => p.id === "default-light")!;
const DEFAULT_DARK = PRESETS.find((p) => p.id === "default-dark")!;

const DEFAULT_STATE: ThemeState = {
  mode: "system",
  lightId: DEFAULT_LIGHT.id,
  darkId: DEFAULT_DARK.id,
  custom: [],
};

function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value);
}

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(cleaned)) return `#${cleaned.toLowerCase()}`;
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    const [r, g, b] = cleaned.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function sanitizeColors(raw: unknown, fallback: ThemeColors): ThemeColors {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const next = { ...fallback };
  for (const key of COLOR_KEYS) {
    const val = source[key];
    if (isHex(val)) next[key] = val.toLowerCase();
  }
  return next;
}

function sanitizeCustom(raw: unknown): CustomTheme[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomTheme[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : "";
    const name = typeof rec.name === "string" && rec.name.trim() ? rec.name.trim() : "";
    const base: ThemeBase = rec.base === "dark" ? "dark" : rec.base === "light" ? "light" : "light";
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const fallback = base === "dark" ? DEFAULT_DARK.colors : DEFAULT_LIGHT.colors;
    result.push({ id, name: name.slice(0, 48), base, colors: sanitizeColors(rec.colors, fallback) });
  }
  return result;
}

function readState(): ThemeState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return DEFAULT_STATE;
    const mode: ThemeMode =
      parsed.mode === "light" || parsed.mode === "dark" || parsed.mode === "system" ? parsed.mode : "system";
    const custom = sanitizeCustom(parsed.custom);
    const lightValid = (id: unknown): id is string =>
      typeof id === "string" &&
      (PRESETS.some((p) => p.id === id && p.base === "light") || custom.some((c) => c.id === id && c.base === "light"));
    const darkValid = (id: unknown): id is string =>
      typeof id === "string" &&
      (PRESETS.some((p) => p.id === id && p.base === "dark") || custom.some((c) => c.id === id && c.base === "dark"));
    return {
      mode,
      lightId: lightValid(parsed.lightId) ? parsed.lightId : DEFAULT_LIGHT.id,
      darkId: darkValid(parsed.darkId) ? parsed.darkId : DEFAULT_DARK.id,
      custom,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeState(state: ThemeState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable or quota exceeded; keep in-memory state working.
  }
}

function readSystemDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

function resolveTheme(state: ThemeState, dark: boolean): { id: string; colors: ThemeColors } {
  const targetId = dark ? state.darkId : state.lightId;
  const custom = state.custom.find((c) => c.id === targetId && c.base === (dark ? "dark" : "light"));
  if (custom) return { id: custom.id, colors: custom.colors };
  const preset = PRESETS.find((p) => p.id === targetId && p.base === (dark ? "dark" : "light"));
  if (preset) return { id: preset.id, colors: preset.colors };
  const fallback = dark ? DEFAULT_DARK : DEFAULT_LIGHT;
  return { id: fallback.id, colors: fallback.colors };
}

function toStyle(colors: ThemeColors, dark: boolean): CSSProperties {
  return {
    colorScheme: dark ? "dark" : "light",
    "--canvas": colors.canvas,
    "--sidebar-bg": colors.sidebarBg,
    "--ink": colors.ink,
    "--ink-muted": colors.inkMuted,
    "--ink-subtle": colors.inkSubtle,
    "--line": colors.line,
    "--hover": colors.hover,
    "--surface": colors.surface,
    "--code-bg": colors.codeBg,
    "--green": colors.green,
    "--green-soft": colors.greenSoft,
    "--on-accent": colors.onAccent,
  } as CSSProperties;
}

function makeId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface EditorDraft {
  id: string | null;
  name: string;
  base: ThemeBase;
  colors: ThemeColors;
}

function ModeSegmentedControl({
  mode,
  label,
  options,
  onChange,
}: {
  mode: ThemeMode;
  label: string;
  options: ReadonlyArray<{ value: ThemeMode; label: string; Icon: typeof Monitor }>;
  onChange: (value: ThemeMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${motion.settingsTabs} grid grid-cols-3 gap-1 overflow-hidden rounded-lg border border-solid border-border bg-muted p-1`}
    >
      {options.map(({ value, label: itemLabel, Icon }) => {
        const pressed = mode === value;
        return (
          <Button
            key={value}
            type="button"
            variant={pressed ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={pressed}
            onClick={() => onChange(value)}
            className={
              pressed
                ? "relative z-10 h-7 min-w-0 justify-center gap-1.5 rounded-[5px] border-0 bg-transparent px-2 text-xs font-medium text-foreground shadow-none transition-[color,transform] duration-150 hover:bg-transparent active:scale-[0.98]"
                : "relative z-10 h-7 min-w-0 justify-center gap-1.5 rounded-[5px] border-0 bg-transparent px-2 text-xs font-medium text-muted-foreground transition-[color,transform] duration-150 hover:bg-transparent hover:text-foreground active:scale-[0.98]"
            }
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{itemLabel}</span>
          </Button>
        );
      })}
    </div>
  );
}

function SwatchPreview({ colors }: { colors: ThemeColors }) {
  return (
    <span
      className="grid h-8 grid-cols-[28%_1fr] overflow-hidden rounded-[4px] border border-solid"
      style={{ borderColor: colors.line }}
      aria-hidden="true"
    >
      <span className="block h-full" style={{ background: colors.sidebarBg }} />
      <span className="flex items-center gap-1 px-1.5" style={{ background: colors.canvas }}>
        <span className="h-1 flex-1 rounded-full" style={{ background: colors.inkMuted }} />
        <span className="size-2 shrink-0 rounded-full" style={{ background: colors.green }} />
      </span>
    </span>
  );
}

export function useTheme(lang: ThemeLang = "en"): {
  dark: boolean;
  style: CSSProperties;
  icon: string;
  accent: string;
  panel: ReactNode;
} {
  const [state, setState] = useState<ThemeState>(readState);
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<keyof ThemeColors, string>>>({});

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    writeState(state);
  }, [state]);

  const dark = state.mode === "system" ? systemDark : state.mode === "dark";
  const active = useMemo(() => resolveTheme(state, dark), [state, dark]);
  const style = useMemo(() => toStyle(active.colors, dark), [active.colors, dark]);
  const t = translations[lang].themes;

  function selectTheme(id: string, base: ThemeBase) {
    setState((prev) => {
      const nextMode: ThemeMode = prev.mode === "system" && (base === "dark") === systemDark ? "system" : base;
      return base === "dark" ? { ...prev, mode: nextMode, darkId: id } : { ...prev, mode: nextMode, lightId: id };
    });
  }

  function startNew() {
    setHexDrafts({});
    setEditor({
      id: null,
      name: `${t.defaultCustomName} ${state.custom.length + 1}`,
      base: dark ? "dark" : "light",
      colors: { ...active.colors },
    });
  }

  function startEdit(theme: CustomTheme) {
    setHexDrafts({});
    setEditor({
      id: theme.id,
      name: theme.name,
      base: theme.base,
      colors: { ...theme.colors },
    });
  }

  function saveEditor() {
    if (!editor) return;
    const name = editor.name.trim();
    if (!name) return;
    const id = editor.id ?? makeId();
    const saved: CustomTheme = {
      id,
      name: name.slice(0, 48),
      base: editor.base,
      colors: { ...editor.colors },
    };
    setState((prev) => {
      const exists = prev.custom.some((c) => c.id === id);
      const custom = exists ? prev.custom.map((c) => (c.id === id ? saved : c)) : [...prev.custom, saved];
      const nextMode: ThemeMode =
        prev.mode === "system" && (saved.base === "dark") === systemDark ? "system" : saved.base;
      return saved.base === "dark"
        ? { ...prev, mode: nextMode, darkId: id, custom }
        : { ...prev, mode: nextMode, lightId: id, custom };
    });
    setEditor(null);
  }

  function deleteCustom(id: string) {
    setState((prev) => {
      const custom = prev.custom.filter((c) => c.id !== id);
      return {
        ...prev,
        lightId: prev.lightId === id ? DEFAULT_LIGHT.id : prev.lightId,
        darkId: prev.darkId === id ? DEFAULT_DARK.id : prev.darkId,
        custom,
      };
    });
    setEditor((prev) => (prev?.id === id ? null : prev));
  }

  const panel: ReactNode = (
    <div className="flex flex-col gap-5 text-start font-sans text-[13px] leading-snug text-foreground">
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-foreground">{t.appearance}</span>
        <ModeSegmentedControl
          mode={state.mode}
          label={t.appearance}
          options={[
            { value: "system", label: t.system, Icon: Monitor },
            { value: "light", label: t.light, Icon: Sun },
            { value: "dark", label: t.dark, Icon: Moon },
          ]}
          onChange={(value) => setState((prev) => ({ ...prev, mode: value }))}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-foreground">{t.presets}</span>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-2">
          {PRESETS.map((preset) => {
            const isActive = active.id === preset.id;
            const label = translations[lang].presets[preset.name];
            return (
              <div
                key={preset.id}
                data-active={isActive}
                className={
                  isActive
                    ? "flex min-w-0 flex-col rounded-lg border border-solid border-primary bg-accent-soft p-1.5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--green)_22%,transparent)] transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.98]"
                    : "flex min-w-0 flex-col rounded-lg border border-solid border-border bg-muted p-1.5 transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out hover:border-subtle hover:bg-accent active:scale-[0.98]"
                }
              >
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectTheme(preset.id, preset.base)}
                  className="flex w-full min-w-0 cursor-pointer flex-col gap-1.5 border-0 bg-transparent p-0 text-start font-[inherit] text-inherit"
                >
                  <SwatchPreview colors={preset.colors} />
                  <span className="flex min-w-0 items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-foreground">{label}</span>
                    {isActive && (
                      <span
                        className={`${styles.activeBadge} inline-flex shrink-0 items-center text-primary`}
                        aria-label={t.active}
                      >
                        <Check className="size-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-foreground">{t.custom}</span>
          {!editor && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startNew}
              className="h-7 shrink-0 gap-1 border-solid border-border bg-muted px-2.5 text-xs font-medium text-foreground transition-[color,background-color,border-color,transform] duration-150 hover:border-subtle hover:bg-accent hover:text-accent-foreground active:scale-[0.97]"
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.newTheme}</span>
            </Button>
          )}
        </div>

        {state.custom.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-2">
            {state.custom.map((item) => {
              const isActive = active.id === item.id;
              return (
                <div
                  key={item.id}
                  data-active={isActive}
                  className={
                    isActive
                      ? "flex min-w-0 flex-col gap-1.5 rounded-lg border border-solid border-primary bg-accent-soft p-1.5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--green)_22%,transparent)] transition-[background-color,border-color,box-shadow] duration-150 ease-out"
                      : "flex min-w-0 flex-col gap-1.5 rounded-lg border border-solid border-border bg-muted p-1.5 transition-[background-color,border-color,box-shadow] duration-150 ease-out hover:border-subtle hover:bg-accent"
                  }
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => selectTheme(item.id, item.base)}
                    className="flex w-full min-w-0 cursor-pointer flex-col border-0 bg-transparent p-0 text-start font-[inherit] text-inherit"
                  >
                    <SwatchPreview colors={item.colors} />
                  </button>
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <button
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => selectTheme(item.id, item.base)}
                      className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-start font-[inherit] text-xs font-medium text-foreground"
                    >
                      {item.name}
                    </button>
                    <span className="inline-flex shrink-0 items-center gap-0.5">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t.edit}
                            onClick={() => startEdit(item)}
                            className="size-6 rounded border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.94]"
                          >
                            <Pencil className="size-3" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{t.edit}</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t.del}
                            onClick={() => deleteCustom(item.id)}
                            className={`size-6 rounded border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent active:scale-[0.94] ${styles.dangerHover}`}
                          >
                            <Trash2 className="size-3" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top">{t.del}</TooltipContent>
                      </Tooltip>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          !editor && <p className="m-0 text-xs text-muted-foreground">{t.noCustom}</p>
        )}

        {editor && (
          <form
            className={`${styles.editorForm} flex flex-col gap-3 rounded-lg border border-solid border-border bg-muted p-3`}
            onSubmit={(e) => {
              e.preventDefault();
              saveEditor();
            }}
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Input
                type="text"
                value={editor.name}
                maxLength={48}
                placeholder={t.themeName}
                aria-label={t.themeName}
                className="h-8 min-w-0 border-solid border-border bg-background text-xs text-foreground placeholder:text-muted-foreground/75"
                onChange={(e) => setEditor((prev) => (prev ? { ...prev, name: e.target.value } : prev))}
              />
              <div
                role="group"
                aria-label={t.appearance}
                className="inline-flex shrink-0 gap-0.5 rounded-md border border-solid border-border bg-background p-0.5"
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-pressed={editor.base === "light"}
                      aria-label={t.light}
                      onClick={() => setEditor((prev) => (prev ? { ...prev, base: "light" } : prev))}
                      className={
                        editor.base === "light"
                          ? "size-7 rounded-[4px] border-0 bg-accent-soft text-primary transition-[color,background-color,transform] duration-150 hover:bg-accent-soft hover:text-primary active:scale-[0.94]"
                          : "size-7 rounded-[4px] border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.94]"
                      }
                    >
                      <Sun className="size-3.5" aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">{t.light}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-pressed={editor.base === "dark"}
                      aria-label={t.dark}
                      onClick={() => setEditor((prev) => (prev ? { ...prev, base: "dark" } : prev))}
                      className={
                        editor.base === "dark"
                          ? "size-7 rounded-[4px] border-0 bg-accent-soft text-primary transition-[color,background-color,transform] duration-150 hover:bg-accent-soft hover:text-primary active:scale-[0.94]"
                          : "size-7 rounded-[4px] border-0 bg-transparent text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.94]"
                      }
                    >
                      <Moon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">{t.dark}</TooltipContent>
                </Tooltip>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {COLOR_KEYS.map((key) => {
                const draftValue = hexDrafts[key];
                const displayed = draftValue ?? editor.colors[key];
                const invalid = draftValue !== undefined && normalizeHex(draftValue) === null;
                return (
                  <div
                    key={key}
                    className={`flex min-w-0 items-center gap-2 rounded-md border border-solid bg-background px-2 py-1.5 transition-[border-color,box-shadow] duration-150 hover:border-subtle focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/15 ${
                      invalid ? "border-destructive focus-within:ring-destructive/15" : "border-border"
                    }`}
                  >
                    <input
                      type="color"
                      aria-label={t.colors[key]}
                      className={styles.colorInput}
                      value={editor.colors[key]}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (!isHex(value)) return;
                        setHexDrafts((prev) => {
                          if (!(key in prev)) return prev;
                          const next = { ...prev };
                          delete next[key];
                          return next;
                        });
                        setEditor((prev) =>
                          prev ? { ...prev, colors: { ...prev.colors, [key]: value.toLowerCase() } } : prev,
                        );
                      }}
                    />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-[11px] font-medium text-foreground">{t.colors[key]}</span>
                      <input
                        type="text"
                        dir="ltr"
                        spellCheck={false}
                        autoComplete="off"
                        maxLength={7}
                        aria-label={`${t.colors[key]} hex`}
                        aria-invalid={invalid || undefined}
                        value={displayed}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setHexDrafts((prev) => ({ ...prev, [key]: raw }));
                          const normalized = normalizeHex(raw);
                          if (normalized) {
                            setEditor((prev) =>
                              prev ? { ...prev, colors: { ...prev.colors, [key]: normalized } } : prev,
                            );
                          }
                        }}
                        onBlur={() => {
                          setHexDrafts((prev) => {
                            if (!(key in prev)) return prev;
                            const next = { ...prev };
                            delete next[key];
                            return next;
                          });
                        }}
                        className="w-full min-w-0 rounded border-0 bg-transparent p-0 text-start font-mono text-[10px] tabular-nums text-muted-foreground outline-none focus:text-foreground"
                      />
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditor(null)}
                className="h-8 gap-1.5 border-0 bg-transparent px-2.5 text-xs font-medium text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-[0.97]"
              >
                <X className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.cancel}</span>
              </Button>
              <Button
                type="submit"
                variant="default"
                size="sm"
                disabled={!editor.name.trim()}
                className="h-8 gap-1.5 border-0 bg-primary px-3 text-xs font-medium text-primary-foreground transition-[color,background-color,opacity,transform] duration-150 active:scale-[0.97]"
              >
                <Check className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.save}</span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  const { green: accent, onAccent } = active.colors;
  const icon = useMemo(() => {
    // The favicon and sidebar image each render in an isolated SVG document.
    const svg = mark.replace("<svg ", `<svg style="--accent:${accent};--on-accent:${onAccent}" `);
    return "data:image/svg+xml," + encodeURIComponent(svg);
  }, [accent, onAccent]);

  return { dark, style, panel, icon, accent };
}
