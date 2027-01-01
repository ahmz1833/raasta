import type { PdfComponentSpec } from "@raasta/export";
import type { ComponentRenderContext, MdxComponentSpec, PropValue } from "@raasta/core";

/**
 * Component previews use inline styles (not workbench CSS) so they look the same
 * inside a shadow root (`<raasta-editor>`) and never depend on `.wb-` page styles.
 */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: string,
  attrs: Record<string, string> = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (style) el.style.cssText = style;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) el.append(c);
  return el;
}

const str = (v: PropValue | undefined, fallback = ""): string => (typeof v === "string" ? v : v == null ? fallback : String(v));

function slot(tag: "div" | "span" = "div", style = ""): HTMLElement {
  return h(tag, style, { "data-rst-slot": "children" });
}

const ALERT_COLORS: Record<string, { bg: string; border: string; icon: string }> = {
  info: { bg: "color-mix(in srgb, #2563eb 10%, transparent)", border: "#2563eb", icon: "ℹ" },
  warning: { bg: "color-mix(in srgb, #d97706 12%, transparent)", border: "#d97706", icon: "⚠" },
  danger: { bg: "color-mix(in srgb, #dc2626 10%, transparent)", border: "#dc2626", icon: "⛔" },
};

const BADGE_COLORS: Record<string, string> = {
  green: "#15803d",
  red: "#b91c1c",
  blue: "#1d4ed8",
  gray: "#4b5563",
};

export const ALERT: PdfComponentSpec = {
  name: "Alert",
  kind: "flow",
  hasChildren: true,
  label: { en: "Alert", fa: "هشدار" },
  description: { en: "Highlighted message box", fa: "کادر پیام برجسته" },
  defaultChildren: "متن هشدار",
  props: {
    type: { type: "enum", options: ["info", "warning", "danger"], default: "info", label: { en: "Type", fa: "نوع" } },
    title: { type: "string", dir: "auto", label: { en: "Title", fa: "عنوان" } },
  },
  pdf(props) {
    const icon = props.type === "danger" || props.type === "warning" ? props.type : "info";
    return { kind: "panel", title: str(props.title), icon, accent: ALERT_COLORS[icon]!.border };
  },
  render(ctx: ComponentRenderContext) {
    const type = str(ctx.props.type, "info");
    const c = ALERT_COLORS[type] ?? ALERT_COLORS.info!;
    const title = str(ctx.props.title);
    return h(
      "div",
      `border-inline-start: 4px solid ${c.border}; background: ${c.bg}; padding: .6em .9em; border-radius: 6px; margin: .4em 0;`,
      { "data-wb-component": "Alert", "data-type": type, role: "note" },
      ...(title
        ? [h("div", "font-weight: 700; margin-bottom: .25em;", { dir: "auto" },
            h("span", "margin-inline: .15em;", { dir: "ltr", "aria-hidden": "true" }, c.icon), " ", title)]
        : []),
      slot(),
    );
  },
};

export const VIDEO: PdfComponentSpec = {
  name: "Video",
  kind: "flow",
  hasChildren: false,
  label: { en: "Video", fa: "ویدیو" },
  props: {
    src: { type: "url", required: true, label: { en: "Source URL", fa: "نشانی" }, dir: "ltr" },
    title: { type: "string", dir: "auto", label: { en: "Title", fa: "عنوان" } },
  },
  pdf(props) {
    return { kind: "video", src: str(props.src), title: str(props.title) };
  },
  render(ctx) {
    const src = str(ctx.props.src);
    const title = str(ctx.props.title);
    // A poster box instead of a real <video> keeps previews offline and deterministic.
    return h(
      "div",
      "display: grid; place-items: center; gap: .3em; aspect-ratio: 16 / 9; max-width: 32rem; background: #111827; color: #f9fafb; border-radius: 8px; margin: .4em auto; padding: 1em; text-align: center;",
      { "data-wb-component": "Video" },
      h("div", "font-size: 2.2em; line-height: 1;", { "aria-hidden": "true" }, "▶"),
      h("div", "font-weight: 600;", { dir: "auto" }, title || "—"),
      h("code", "font-size: .75em; opacity: .7; direction: ltr; unicode-bidi: isolate; word-break: break-all;", {}, src || "(missing src)"),
    );
  },
};

export const TABS: PdfComponentSpec = {
  name: "Tabs",
  kind: "flow",
  hasChildren: true,
  label: { en: "Tabs", fa: "زبانه‌ها" },
  defaultChildren: '<Tab label="اول">\n\nمحتوای زبانهٔ اول\n\n</Tab>',
  pdf() {
    return { kind: "group", title: "Tabs" };
  },
  render() {
    return h(
      "div",
      "border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 8px; padding: .5em; margin: .4em 0;",
      { "data-wb-component": "Tabs" },
      h("div", "font-size: .75em; opacity: .65; margin-bottom: .3em;", {}, "Tabs"),
      slot("div", "display: grid; gap: .4em;"),
    );
  },
};

export const TAB: PdfComponentSpec = {
  name: "Tab",
  kind: "flow",
  hasChildren: true,
  label: { en: "Tab", fa: "زبانه" },
  props: { label: { type: "string", required: true, dir: "auto", label: { en: "Label", fa: "برچسب" } } },
  pdf(props) {
    return { kind: "panel", title: str(props.label, "…"), accent: "#6366f1", edge: "top" };
  },
  render(ctx) {
    return h(
      "div",
      "border-top: 2px solid #6366f1; padding: .3em .5em; background: color-mix(in srgb, #6366f1 6%, transparent);",
      { "data-wb-component": "Tab" },
      h("div", "font-weight: 600; color: #4f46e5;", { dir: "auto" }, str(ctx.props.label, "…")),
      slot(),
    );
  },
};

export const FIGURE: PdfComponentSpec = {
  name: "Figure",
  kind: "flow",
  hasChildren: true,
  label: { en: "Figure", fa: "شکل" },
  props: {
    src: { type: "url", dir: "ltr", label: { en: "Image URL", fa: "نشانی تصویر" } },
    caption: { type: "string", dir: "auto", label: { en: "Caption", fa: "زیرنویس" } },
  },
  pdf(props) {
    return { kind: "figure", src: str(props.src), caption: str(props.caption) };
  },
  render(ctx) {
    const src = str(ctx.props.src);
    const caption = str(ctx.props.caption);
    const media = /^(https?:|data:image\/|blob:)/i.test(src)
      ? h("img", "max-width: 100%; display: block; margin: 0 auto; border-radius: 4px;", { src, alt: caption })
      : h("div", "padding: 2em; text-align: center; background: color-mix(in srgb, currentColor 8%, transparent);", {}, src || "🖼");
    return h(
      "figure",
      "margin: .6em 0; padding: .5em; border: 1px dashed color-mix(in srgb, currentColor 30%, transparent); border-radius: 8px;",
      { "data-wb-component": "Figure" },
      media,
      slot(),
      ...(caption ? [h("figcaption", "font-size: .85em; opacity: .75; text-align: center;", { dir: "auto" }, caption)] : []),
    );
  },
};

export const BADGE: PdfComponentSpec = {
  name: "Badge",
  kind: "text",
  hasChildren: true,
  label: { en: "Badge", fa: "نشان" },
  defaultChildren: "جدید",
  props: {
    color: { type: "enum", options: ["green", "red", "blue", "gray"], default: "gray", label: { en: "Color", fa: "رنگ" } },
  },
  pdf(props) {
    return { kind: "badge", color: BADGE_COLORS[str(props.color, "gray")] ?? BADGE_COLORS.gray! };
  },
  render(ctx) {
    const color = BADGE_COLORS[str(ctx.props.color, "gray")] ?? BADGE_COLORS.gray!;
    return h(
      "span",
      `display: inline-block; padding: 0 .45em; border-radius: 999px; font-size: .8em; line-height: 1.6; color: #fff; background: ${color}; unicode-bidi: isolate;`,
      { "data-wb-component": "Badge" },
      slot("span"),
    );
  },
};

export const sampleComponents: MdxComponentSpec[] = [ALERT, VIDEO, TABS, TAB, FIGURE, BADGE];
