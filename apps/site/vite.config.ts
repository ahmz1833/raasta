import { defineConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { en } from "./src/i18n/en";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = resolve(here, "../..");

/** GitHub Pages serves the repo under `/raasta/`; override with `SITE_BASE` (or `--base`). */
const PAGES_BASE = "/raasta/";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** `⟦x⟧` in copy marks inline code (isolated LTR), mirroring `richText` at runtime. */
const richHtml = (s: string) =>
  s
    .split(/⟦([^⟧]*)⟧/)
    .map((part, i) => (i % 2 ? `<code dir="ltr">${escapeHtml(part)}</code>` : escapeHtml(part)))
    .join("");

/**
 * Fills empty `data-i18n` elements with the English dictionary so the static HTML ships real
 * copy (first paint, crawlers, no-JS); the runtime only swaps strings when the locale changes.
 */
function staticI18n(): Plugin {
  const dict = en as Record<string, string>;
  return {
    name: "raasta-static-i18n",
    transformIndexHtml(html) {
      return html.replace(
        /(<([a-z0-9-]+)\b[^>]*?\sdata-i18n="([^"]+)"[^>]*>)(<\/\2>)/g,
        (_m, open: string, _tag: string, key: string, close: string) => {
          const text = dict[key];
          if (text == null) throw new Error(`[site] missing en string "${key}"`);
          return open + richHtml(text) + close;
        },
      );
    },
  };
}

export default defineConfig(({ command }) => ({
  root: here,
  base: process.env.SITE_BASE ?? (command === "build" ? PAGES_BASE : "/"),
  plugins: [staticI18n()],
  server: { port: 5180, fs: { allow: [repoRoot] } },
  preview: { port: 5180 },
  optimizeDeps: {
    exclude: ["@raasta/core", "@raasta/editor", "@raasta/renderer", "@raasta/source", "@raasta/wysiwyg"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      input: {
        main: resolve(here, "index.html"),
        lab: resolve(here, "lab/index.html"),
      },
    },
  },
}));
