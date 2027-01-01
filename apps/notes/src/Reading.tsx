import { useT } from "./i18n";
import { Preferences } from "./Settings";
import { useContext, useEffect, useRef } from "react";
import { bindPreviewLinks, createPreview, rendererCss } from "@raasta/renderer";

export function Reading({ content, onLink }: { content: string; onLink: (href: string) => void }) {
  const t = useT();
  const { dark, mermaidStyle } = useContext(Preferences);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = createPreview(host.current!, {
      format: "md",
      target: "render",
      theme: dark ? "dark" : "light",
      mermaidStyle,
    });
    view.update(content);
    const unbind = bindPreviewLinks(view, onLink);
    return () => {
      unbind();
      view.destroy();
    };
  }, [content, onLink, dark, mermaidStyle]);
  return (
    <article aria-label={t("Reading view")}>
      <style>{rendererCss}</style>
      <div ref={host} />
    </article>
  );
}
