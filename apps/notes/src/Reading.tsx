import { useT } from "./i18n";
import { useEffect, useRef } from "react";
import { bindPreviewLinks, createPreview, rendererCss } from "@raasta/renderer";

export function Reading({ content, onLink }: { content: string; onLink: (href: string) => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = createPreview(host.current!, { format: "md", target: "render" });
    view.update(content);
    const unbind = bindPreviewLinks(view, onLink);
    return () => {
      unbind();
      view.destroy();
    };
  }, [content, onLink]);
  return (
    <article aria-label={t("Reading view")}>
      <style>{rendererCss}</style>
      <div ref={host} />
    </article>
  );
}
