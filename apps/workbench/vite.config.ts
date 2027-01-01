import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = resolve(here, "../..");

export default defineConfig({
  root: here,
  // Lets Vite's own injected tags pass webview.html's strict CSP (nonce-raasta-wb).
  html: { cspNonce: "raasta-wb" },
  // Workspace packages export their TS sources; Vite transpiles them like app code.
  server: {
    port: 5173,
    fs: { allow: [repoRoot] },
    // E2E runs must not be reloaded by HMR when library sources change underneath them.
    ...(process.env.RAASTA_E2E ? { hmr: false, watch: null } : {}),
  },
  optimizeDeps: {
    // Discover lazy dependencies at startup so the first export does not reload the editor.
    include: ["@raasta/export > pdfjs-dist", "@raasta/export > @myriaddreamin/typst-ts-web-compiler"],
    // Let workspace sources be transformed on the fly instead of pre-bundled.
    exclude: [
      "@raasta/core",
      "@raasta/editor",
      "@raasta/export",
      "@raasta/react",
      "@raasta/renderer",
      "@raasta/source",
      "@raasta/wysiwyg",
    ],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      input: {
        main: resolve(here, "index.html"),
        react: resolve(here, "react.html"),
        element: resolve(here, "element.html"),
        webview: resolve(here, "webview.html"),
      },
    },
  },
});
