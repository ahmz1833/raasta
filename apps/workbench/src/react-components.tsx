import type { ComponentType, ReactNode } from "react";
import type { MdxComponentSpec } from "@raasta/core";
import { ALERT, BADGE, FIGURE, TAB, TABS, VIDEO } from "./components";

/** React previews mirror the vanilla specs; `children` is the slot the adapter fills. */
type P<T> = T & { children?: ReactNode };

const ALERT_BORDER: Record<string, string> = { info: "#2563eb", warning: "#d97706", danger: "#dc2626" };
const BADGE_BG: Record<string, string> = { green: "#15803d", red: "#b91c1c", blue: "#1d4ed8", gray: "#4b5563" };

function Alert({ type = "info", title, children }: P<{ type?: string; title?: string }>) {
  const c = ALERT_BORDER[type] ?? ALERT_BORDER.info;
  return (
    <div role="note" data-wb-component="Alert" data-react="true" style={{ borderInlineStart: `4px solid ${c}`, padding: ".6em .9em", borderRadius: 6, background: `color-mix(in srgb, ${c} 10%, transparent)` }}>
      {title ? (
        <div dir="auto" style={{ fontWeight: 700 }}>
          {title}
        </div>
      ) : null}
      {children}
    </div>
  );
}

function Video({ src, title }: P<{ src?: string; title?: string }>) {
  return (
    <div data-wb-component="Video" data-react="true" style={{ display: "grid", placeItems: "center", aspectRatio: "16 / 9", maxWidth: "32rem", margin: ".4em auto", background: "#111827", color: "#f9fafb", borderRadius: 8 }}>
      <div style={{ fontSize: "2.2em" }}>▶</div>
      <div dir="auto">{title ?? "—"}</div>
      <code style={{ fontSize: ".75em", opacity: 0.7, unicodeBidi: "isolate", direction: "ltr" }}>{src}</code>
    </div>
  );
}

function Tabs({ children }: P<object>) {
  return (
    <div data-wb-component="Tabs" data-react="true" style={{ border: "1px solid #9993", borderRadius: 8, padding: ".5em" }}>
      {children}
    </div>
  );
}

function Tab({ label, children }: P<{ label?: string }>) {
  return (
    <div data-wb-component="Tab" data-react="true" style={{ borderTop: "2px solid #6366f1", padding: ".3em .5em" }}>
      <div dir="auto" style={{ fontWeight: 600, color: "#4f46e5" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function Figure({ src, caption, children }: P<{ src?: string; caption?: string }>) {
  return (
    <figure data-wb-component="Figure" data-react="true" style={{ margin: ".6em 0", padding: ".5em", border: "1px dashed #9996", borderRadius: 8 }}>
      {src && /^(https?:|data:image\/|blob:)/i.test(src) ? <img src={src} alt={caption ?? ""} style={{ maxWidth: "100%" }} /> : null}
      {children}
      {caption ? <figcaption dir="auto">{caption}</figcaption> : null}
    </figure>
  );
}

function Badge({ color = "gray", children }: P<{ color?: string }>) {
  return (
    <span data-wb-component="Badge" data-react="true" style={{ display: "inline-block", padding: "0 .45em", borderRadius: 999, fontSize: ".8em", color: "#fff", background: BADGE_BG[color] ?? BADGE_BG.gray, unicodeBidi: "isolate" }}>
      {children}
    </span>
  );
}

const strip = ({ render: _r, mount: _m, ...rest }: MdxComponentSpec): Omit<MdxComponentSpec, "render" | "mount"> => rest;

export const reactSpecs: Array<[ComponentType<any>, Omit<MdxComponentSpec, "render" | "mount">]> = [
  [Alert, strip(ALERT)],
  [Video, strip(VIDEO)],
  [Tabs, strip(TABS)],
  [Tab, strip(TAB)],
  [Figure, strip(FIGURE)],
  [Badge, strip(BADGE)],
];
