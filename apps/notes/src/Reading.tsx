import { useT } from "./i18n";
import { useEffect, useRef } from "react";
import { createPreview, rendererCss } from "@raasta/renderer";

export function Reading({ content }: { content: string }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = createPreview(host.current!, { format: "md", target: "render" });
    view.update(content);
    return () => view.destroy();
  }, [content]);
  return (
    <article aria-label={t("Reading view")}>
      <style>{rendererCss}</style>
      <div ref={host} />
    </article>
  );
}
