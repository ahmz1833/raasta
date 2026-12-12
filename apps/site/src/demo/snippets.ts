import type { Lang } from "../lib/highlight";

export type SnippetId = "install" | "vanilla" | "element" | "react" | "component" | "assets";

export interface Snippet {
  file: string;
  lang: Lang;
  code: string;
}

export const SNIPPETS: Record<SnippetId, Snippet> = {
  install: {
    file: "terminal",
    lang: "bash",
    code: `git clone https://github.com/ahmz1833/raasta.git
cd raasta
pnpm install --frozen-lockfile
pnpm dev`,
  },
  vanilla: {
    file: "editor.ts",
    lang: "ts",
    code: `import { createEditor } from "@raasta/editor";

const editor = createEditor(document.getElementById("host")!, {
  preset: "cms",
  locale: "fa",
  dir: "rtl",
  mode: "wysiwyg",
  value: "# Article\\n\\nTry **bold** and \`code()\`.",
  onChange(value) {
    console.log("MDX:", value);
  },
});

// Switch modes or update any option at runtime
editor.setMode("split");`,
  },
  element: {
    file: "index.html",
    lang: "html",
    code: `<script type="module">
  import "@raasta/editor/element";
</script>

<form method="post" action="/articles">
  <raasta-editor
    name="body"
    preset="cms"
    locale="fa"
    dir="rtl"
    mode="wysiwyg"
  >
    <textarea># New article</textarea>
  </raasta-editor>

  <button type="submit">Publish</button>
</form>`,
  },
  react: {
    file: "ArticleEditor.tsx",
    lang: "tsx",
    code: `import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [mdx, setMdx] = useState("# New article");

  return (
    <RaastaEditor
      preset="cms"
      locale="fa"
      theme="auto"
      value={mdx}
      onChange={setMdx}
    />
  );
}`,
  },
  component: {
    file: "note-component.ts",
    lang: "ts",
    code: `import type { MdxComponentSpec } from "@raasta/core";

export const Note: MdxComponentSpec = {
  name: "Note",
  kind: "flow",
  hasChildren: true,
  label: "Note",
  props: {
    tone: { type: "enum", options: ["info", "warning"], default: "info" },
    title: { type: "string", dir: "auto" },
  },
  render(ctx) {
    const box = document.createElement("aside");
    box.className = "note";
    box.dataset.tone = String(ctx.props.tone ?? "info");
    const slot = document.createElement("div");
    slot.setAttribute("data-rst-slot", "children");
    box.append(slot);
    return box;
  },
};`,
  },
  assets: {
    file: "assets.ts",
    lang: "ts",
    code: `import type { AssetAdapter } from "@raasta/core";

export const assets: AssetAdapter = {
  accept: "image/*",
  maxSize: 8 * 1024 * 1024,
  async upload(file, { onProgress, signal }) {
    const form = new FormData();
    form.append("file", file);
    onProgress(0.2);
    const res = await fetch("/api/upload", { method: "POST", body: form, signal });
    const data = await res.json();
    onProgress(1);
    return { url: data.url, alt: file.name };
  },
};`,
  },
};
