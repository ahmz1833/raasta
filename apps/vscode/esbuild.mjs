import { cpSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const here = import.meta.dirname;
const { values } = parseArgs({
  options: {
    production: { type: "boolean", default: false },
    /** Folder with a node_modules that holds the packed `@raasta/*` packages (see scripts/install-packed.mjs). */
    packed: { type: "string" },
  },
});
const require = createRequire(join(here, "package.json"));
const packed = values.packed && resolve(values.packed);

/** Resolve Raasta and everything it imports from the packed packages instead of the workspace. */
const usePacked = {
  name: "packed-raasta",
  setup(b) {
    b.onResolve({ filter: /^(?:@raasta\/|@codemirror\/state$)/ }, (args) =>
      args.pluginData === packed
        ? undefined
        : b.resolve(args.path, { kind: args.kind, resolveDir: packed, pluginData: packed }),
    );
  },
};

const common = {
  bundle: true,
  minify: values.production,
  sourcemap: values.production ? false : "linked",
  legalComments: "none",
  logLevel: "warning",
  metafile: true,
  plugins: packed ? [usePacked] : [],
};

rmSync(join(here, "dist"), { recursive: true, force: true });
const webview = join(here, "dist", "webview");
const results = await Promise.all([
  build({
    ...common,
    entryPoints: [join(here, "src/host/extension.ts")],
    outfile: join(here, "dist/extension.cjs"),
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["vscode"],
  }),
  build({
    ...common,
    entryPoints: [
      join(here, "src/webview/main.ts"),
      join(here, "src/webview/preview.ts"),
      join(here, "src/webview/diff.ts"),
    ],
    outdir: webview,
    platform: "browser",
    format: "esm",
    splitting: true,
    chunkNames: "chunks/[hash]",
    target: "chrome140",
  }),
]);

cpSync(join(here, "src/webview/page.css"), join(webview, "page.css"));
const vazirmatn = dirname(require.resolve("@fontsource-variable/vazirmatn/package.json"));
const editor = realpathSync(join(packed || here, "node_modules/@raasta/editor"));
const katex = dirname(createRequire(join(editor, "package.json")).resolve("katex/package.json"));
mkdirSync(join(webview, "fonts"), { recursive: true });
cpSync(join(katex, "dist/fonts"), join(webview, "fonts"), {
  recursive: true,
  filter: (f) => !/\.(?:ttf|woff)$/.test(f),
});
cpSync(join(vazirmatn, "files/vazirmatn-arabic-wght-normal.woff2"), join(webview, "fonts/vazirmatn.woff2"));
// Only the Arabic-script subset ships; Latin text uses the fonts of VS Code and the system.
const range = /arabic-wght-normal\.woff2[^}]*?unicode-range:\s*([^;}]+)/s.exec(
  readFileSync(join(vazirmatn, "index.css"), "utf8"),
)?.[1];
if (!range) throw new Error("Vazirmatn's stylesheet has changed");
// Spaces are in Vazirmatn's Arabic subset too, but must keep the width of VS Code's font.
const arabicRange = range.replace(/U\+(?:0|D|20|A0),\s*/g, "").trim();
writeFileSync(
  join(webview, "vazirmatn.css"),
  `@font-face { font-family: "Vazirmatn"; font-weight: 100 900; font-display: swap; src: url("./fonts/vazirmatn.woff2") format("woff2"); unicode-range: ${arabicRange}; }\n`,
);
writeFileSync(join(here, "dist/meta.json"), JSON.stringify(results.map((r) => Object.keys(r.metafile.inputs))));
