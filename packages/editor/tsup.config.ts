import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, defineConfig } from "tsup";

const here = __dirname;

/**
 * Emits `dist/raasta.css` (plus `src/styles/raasta.css` for the dev `./style.css` export) from the
 * same `buildEditorCss` used at runtime, with KaTeX fonts copied next to it so the stylesheet works
 * offline / under CSP without any CDN.
 */
async function writeCss() {
  const tmp = join(here, "node_modules", ".cache", "raasta-css");
  await build({
    config: false,
    entry: { "css-entry": join(here, "scripts", "css-entry.ts") },
    outDir: tmp,
    format: ["esm"],
    platform: "node",
    target: "node20",
    noExternal: [/.*/],
    external: ["mermaid"],
    dts: false,
    sourcemap: false,
    clean: true,
    silent: true,
  });
  const mod = (await import(`${pathToFileURL(join(tmp, "css-entry.js")).href}?t=${Date.now()}`)) as {
    buildEditorCss(o: { katexFontsUrl?: string | false }): string;
  };
  const css = mod.buildEditorCss({ katexFontsUrl: "./fonts" });
  mkdirSync(join(here, "dist"), { recursive: true });
  writeFileSync(join(here, "dist", "raasta.css"), css);
  mkdirSync(join(here, "src", "styles"), { recursive: true });
  writeFileSync(join(here, "src", "styles", "raasta.css"), css);

  const require = createRequire(join(here, "package.json"));
  const fontsDir = join(dirname(require.resolve("katex/package.json")), "dist", "fonts");
  for (const target of [join(here, "dist", "fonts"), join(here, "src", "styles", "fonts")]) {
    mkdirSync(target, { recursive: true });
    for (const f of readdirSync(fontsDir)) if (f.endsWith(".woff2")) copyFileSync(join(fontsDir, f), join(target, f));
  }
  console.log(`[raasta] wrote dist/raasta.css (${(css.length / 1024).toFixed(0)} KB) + KaTeX fonts`);
}

export default defineConfig({
  entry: ["src/index.ts", "src/element.ts"],
  format: ["esm"],
  dts: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  external: [/^@raasta\//],
  onSuccess: writeCss,
});

