import { useT } from "./i18n";
import { useEffect, useRef } from "react";
import { createPreview, rendererCss } from "@raasta/renderer";

export function Reading({ content, onLink }: { content: string; onLink: (href: string) => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = createPreview(host.current!, { format: "md", target: "render" });
    view.update(content);
    return () => view.destroy();
  }, [content]);
  return (
    <article
      aria-label={t("Reading view")}
      onClick={(event) => {
        const anchor = (event.target as Element).closest("a[href]");
        if (!anchor) return;
        event.preventDefault();
        const href = anchor.getAttribute("href") ?? "";
        if (href.startsWith("#")) {
          let id: string;
          try {
            id = decodeURIComponent(href.slice(1));
          } catch {
            return;
          }
          host.current?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView();
        } else onLink(href);
      }}
    >
      <style>{rendererCss}</style>
      <div ref={host} />
    </article>
  );
}
