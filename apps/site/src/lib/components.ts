import type { ComponentRenderContext, MdxComponentSpec, PropValue } from "@raasta/core";

const str = (v: PropValue | undefined, fallback = ""): string => (typeof v === "string" ? v : v == null ? fallback : String(v));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, attrs: Record<string, string> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

const ICONS: Record<string, string> = { info: "i", success: "✓", warning: "!" };

/** Demo components share site CSS classes (`.demo-*`), so they follow the page theme. */
export const NOTE: MdxComponentSpec = {
  name: "Note",
  kind: "flow",
  hasChildren: true,
  label: { en: "Note", fa: "یادداشت" },
  description: { en: "A toned message box with a title", fa: "کادر پیام رنگی با عنوان" },
  defaultChildren: "متن یادداشت",
  props: {
    tone: { type: "enum", options: ["info", "success", "warning"], default: "info", label: { en: "Tone", fa: "حالت" } },
    title: { type: "string", dir: "auto", label: { en: "Title", fa: "عنوان" } },
  },
  render(ctx: ComponentRenderContext) {
    const tone = str(ctx.props.tone, "info");
    const title = str(ctx.props.title);
    return el(
      "aside",
      "demo-note",
      { "data-tone": tone, role: "note" },
      el("span", "demo-note-icon", { "aria-hidden": "true" }, ICONS[tone] ?? "i"),
      el("div", "demo-note-body", {}, ...(title ? [el("strong", "demo-note-title", { dir: "auto" }, title)] : []), el("div", "", { "data-rst-slot": "children" })),
    );
  },
};

export const KBD: MdxComponentSpec = {
  name: "Kbd",
  kind: "text",
  hasChildren: true,
  label: { en: "Keyboard key", fa: "کلید صفحه‌کلید" },
  defaultChildren: "Shift",
  render() {
    return el("kbd", "demo-kbd", { dir: "ltr" }, el("span", "", { "data-rst-slot": "children" }));
  },
};

export const STAT: MdxComponentSpec = {
  name: "Stat",
  kind: "flow",
  hasChildren: false,
  label: { en: "Statistic", fa: "آمار" },
  description: { en: "A big number with a caption", fa: "یک عدد بزرگ با توضیح" },
  props: {
    value: { type: "string", required: true, default: "۹۹٪", label: { en: "Value", fa: "مقدار" }, dir: "auto" },
    label: { type: "string", default: "رضایت نویسندگان", label: { en: "Label", fa: "برچسب" }, dir: "auto" },
    trend: { type: "enum", options: ["up", "down", "flat"], default: "up", label: { en: "Trend", fa: "روند" } },
  },
  render(ctx) {
    const trend = str(ctx.props.trend, "up");
    const arrow = trend === "up" ? "↗" : trend === "down" ? "↘" : "→";
    return el(
      "div",
      "demo-stat",
      { "data-trend": trend },
      el("span", "demo-stat-value", { dir: "auto" }, str(ctx.props.value, "—")),
      el("span", "demo-stat-label", { dir: "auto" }, `${arrow} ${str(ctx.props.label)}`),
    );
  },
};

export const demoComponents: MdxComponentSpec[] = [NOTE, STAT, KBD];
