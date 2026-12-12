import type { EditorState } from "prosemirror-state";
import { en, fa, localize, type CommandArgs, type CommandId, type EditorController, type FeatureFlags, type Locale } from "@raasta/core";
import type { WysiwygPluginContext } from "./contract.js";
import { commandAllowed } from "./commands.js";
import { componentsEnabled, normalizeSearch, types } from "./util.js";

export type SlashAction =
  | { kind: "command"; command: CommandId; args?: CommandArgs[keyof CommandArgs] }
  | { kind: "markdown"; markdown: string }
  | { kind: "run"; run: (editor: EditorController) => void }
  | { kind: "image" }
  | { kind: "component"; name: string };

export interface SlashItem {
  id: string;
  label: string;
  group: string;
  groupLabel: string;
  icon?: string;
  customIcon?: string;
  /** Normalized search haystacks: labels in every locale + keywords. */
  search: string[];
  action: SlashAction;
}

interface BuiltIn {
  id: string;
  labelKey: string;
  /** Extra catalog keys whose text is searchable in both locales. */
  alsoKeys?: string[];
  kwKey: string;
  group: "basic" | "lists" | "media" | "advanced";
  icon: string;
  action: SlashAction;
  requires?: (f: FeatureFlags, state: EditorState) => boolean;
}

const CALLOUT_KINDS = ["note", "tip", "info", "warning", "danger"] as const;

const BUILT_INS: BuiltIn[] = [
  { id: "paragraph", labelKey: "cmd.paragraph", kwKey: "slash.kw.paragraph", group: "basic", icon: "paragraph", action: { kind: "command", command: "paragraph" } },
  ...([1, 2, 3] as const).map(
    (level): BuiltIn => ({
      id: `heading${level}`,
      labelKey: `cmd.heading${level}`,
      alsoKeys: ["cmd.heading"],
      kwKey: `slash.kw.heading${level}`,
      group: "basic",
      icon: `heading${level}`,
      action: { kind: "command", command: "heading", args: { level } },
    }),
  ),
  { id: "blockquote", labelKey: "cmd.blockquote", kwKey: "slash.kw.blockquote", group: "basic", icon: "blockquote", action: { kind: "command", command: "blockquote" } },
  { id: "hr", labelKey: "cmd.hr", kwKey: "slash.kw.hr", group: "basic", icon: "hr", action: { kind: "command", command: "hr" } },
  { id: "bulletList", labelKey: "cmd.bulletList", kwKey: "slash.kw.bulletList", group: "lists", icon: "bulletList", action: { kind: "command", command: "bulletList" } },
  { id: "orderedList", labelKey: "cmd.orderedList", kwKey: "slash.kw.orderedList", group: "lists", icon: "orderedList", action: { kind: "command", command: "orderedList" } },
  { id: "taskList", labelKey: "cmd.taskList", kwKey: "slash.kw.taskList", group: "lists", icon: "taskList", action: { kind: "command", command: "taskList" }, requires: (f) => f.taskLists },
  { id: "image", labelKey: "cmd.image", kwKey: "slash.kw.image", group: "media", icon: "image", action: { kind: "image" }, requires: (f) => f.images },
  { id: "table", labelKey: "cmd.table", kwKey: "slash.kw.table", group: "advanced", icon: "table", action: { kind: "command", command: "table", args: { rows: 3, cols: 3 } }, requires: (f) => f.gfmTables },
  { id: "codeBlock", labelKey: "cmd.codeBlock", kwKey: "slash.kw.codeBlock", group: "advanced", icon: "codeBlock", action: { kind: "command", command: "codeBlock" }, requires: (f) => f.codeBlocks },
  { id: "mermaid", labelKey: "cmd.mermaid", kwKey: "slash.kw.mermaid", group: "advanced", icon: "mermaid", action: { kind: "command", command: "mermaid" }, requires: (f) => f.mermaid && f.codeBlocks },
  { id: "mathBlock", labelKey: "cmd.mathBlock", kwKey: "slash.kw.mathBlock", group: "advanced", icon: "mathBlock", action: { kind: "command", command: "mathBlock" }, requires: (f) => f.math },
  { id: "inlineMath", labelKey: "cmd.inlineMath", kwKey: "slash.kw.inlineMath", group: "advanced", icon: "inlineMath", action: { kind: "command", command: "inlineMath" }, requires: (f) => f.math },
  ...CALLOUT_KINDS.map(
    (kind): BuiltIn => ({
      id: `callout-${kind}`,
      labelKey: `callout.${kind}`,
      alsoKeys: ["cmd.callout"],
      kwKey: "slash.kw.callout",
      group: "advanced",
      icon: "callout",
      action: { kind: "command", command: "callout", args: { kind } },
      requires: (f) => f.callouts,
    }),
  ),
  {
    id: "frontmatter",
    labelKey: "cmd.frontmatter",
    kwKey: "slash.kw.frontmatter",
    group: "advanced",
    icon: "frontmatter",
    action: { kind: "command", command: "frontmatter" },
    requires: (f, state) => f.frontmatter && state.doc.firstChild?.type !== types(state.schema).frontmatter,
  },
];

const GROUP_ORDER = ["basic", "lists", "media", "advanced", "components"];

const catalogs: Record<Locale, Record<string, string>> = { en, fa };

function inAllLocales(key: string): string[] {
  return [catalogs.en[key], catalogs.fa[key]].filter((s): s is string => !!s);
}

function keywords(key: string): string[] {
  return inAllLocales(key).flatMap((s) => s.split(/[,،]/));
}

function haystack(parts: Array<string | undefined>): string[] {
  return [...new Set(parts.filter((p): p is string => !!p).map(normalizeSearch).filter(Boolean))];
}

function groupLabel(ctx: WysiwygPluginContext, group: string): string {
  const key = `menu.group.${group}`;
  const label = ctx.engine.t(key);
  return label === key ? group : label;
}

/** Items available at `state`, already filtered by feature flags. */
export function buildSlashItems(ctx: WysiwygPluginContext, state: EditorState): SlashItem[] {
  const o = ctx.getOptions();
  const f = o.features;
  const t = (k: string) => ctx.engine.t(k);
  const out: SlashItem[] = [];

  for (const b of BUILT_INS) {
    if (b.requires && !b.requires(f, state)) continue;
    let label = t(b.labelKey);
    if (b.id.startsWith("callout-")) label = `${t("cmd.callout")}: ${label}`;
    out.push({
      id: b.id,
      label,
      group: b.group,
      groupLabel: groupLabel(ctx, b.group),
      icon: b.icon,
      search: haystack([label, ...inAllLocales(b.labelKey), ...(b.alsoKeys ?? []).flatMap(inAllLocales), ...keywords(b.kwKey), b.id]),
      action: b.action,
    });
  }

  if (componentsEnabled(ctx)) {
    for (const spec of ctx.engine.registry.list()) {
      if (spec.hidden) continue;
      const label = localize(spec.label, o.locale) || spec.name;
      out.push({
        id: `component:${spec.name}`,
        label,
        group: "components",
        groupLabel: groupLabel(ctx, "components"),
        icon: "component",
        ...(spec.icon ? { customIcon: spec.icon } : {}),
        search: haystack([
          label,
          spec.name,
          localize(spec.label, "en"),
          localize(spec.label, "fa"),
          localize(spec.description, "en"),
          localize(spec.description, "fa"),
          ...keywords("slash.kw.component"),
        ]),
        action: { kind: "component", name: spec.name },
      });
    }
  }

  for (const spec of o.extensions.slashCommands ?? []) {
    let action: SlashAction | null = null;
    if (spec.run) action = { kind: "run", run: spec.run };
    else if (spec.command) action = spec.args === undefined ? { kind: "command", command: spec.command } : { kind: "command", command: spec.command, args: spec.args };
    else if (spec.markdown != null) action = { kind: "markdown", markdown: spec.markdown };
    if (!action) continue;
    if (action.kind === "command" && !commandAllowed(action.command, ctx)) continue;
    const label = localize(spec.label, o.locale) || spec.id;
    const group = spec.group ?? "advanced";
    out.push({
      id: spec.id,
      label,
      group,
      groupLabel: groupLabel(ctx, group),
      ...(spec.icon ? { customIcon: spec.icon } : {}),
      icon: "plus",
      search: haystack([label, localize(spec.label, "en"), localize(spec.label, "fa"), spec.id, ...(spec.keywords ?? [])]),
      action,
    });
  }

  const rank = (g: string) => {
    const i = GROUP_ORDER.indexOf(g);
    return i < 0 ? GROUP_ORDER.length : i;
  };
  return out
    .map((item, i) => ({ item, i }))
    .sort((a, b) => rank(a.item.group) - rank(b.item.group) || a.i - b.i)
    .map((x) => x.item);
}

/** 0 = no match; higher is better. Both arguments must be normalized. */
export function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const idx = target.indexOf(query);
  const lengthPenalty = Math.min(target.length - query.length, 40) * 0.1;
  if (idx === 0) return 100 - lengthPenalty;
  if (idx > 0) {
    const boundary = /[\s\-_/.:·(]/.test(target[idx - 1]!);
    return (boundary ? 85 : 60) - lengthPenalty;
  }
  let from = 0;
  let last = -1;
  let gaps = 0;
  for (const ch of query) {
    if (ch === " ") continue;
    const found = target.indexOf(ch, from);
    if (found < 0) return 0;
    if (last >= 0) gaps += found - last - 1;
    last = found;
    from = found + 1;
  }
  // Subsequences with large gaps are noise, not intent.
  if (gaps > query.length * 2) return 0;
  return Math.max(1, 40 - gaps * 2 - lengthPenalty);
}

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = normalizeSearch(query);
  if (!q) return items;
  return items
    .map((item, i) => ({ item, i, score: Math.max(0, ...item.search.map((s) => fuzzyScore(q, s))) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.item);
}
