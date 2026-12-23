import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createVSIX } from "@vscode/vsce";

const here = resolve(import.meta.dirname, "..");
const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));

/** Name, license and license text of every package that ended up in the bundle or whose fonts ship. */
function notices() {
  const inputs = JSON.parse(readFileSync(join(here, "dist/meta.json"), "utf8")).flat();
  const roots = new Set([dirname(join(here, "node_modules/@fontsource-variable/vazirmatn/package.json"))]);
  for (const input of inputs) {
    const root = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input)?.[1];
    if (root && !root.includes("/@raasta/")) roots.add(resolve(root));
  }
  const entries = new Map();
  for (const root of roots) {
    const { name, version, license } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const read = (pattern) => {
      const file = readdirSync(root).find((f) => pattern.test(f));
      return file && readFileSync(join(root, file), "utf8").trim();
    };
    // Some small packages state their license only in the README.
    const text = read(/^(licen[cs]e|copying)/i) ?? /^(?:#+ *)?licen[cs]e[ :]*$[^]*/im.exec(read(/^readme/i) ?? "")?.[0];
    if (!text && !license) throw Error(`${name} has no license`);
    entries.set(`${name}@${version}`, `${name} ${version} (${license ?? "see below"})\n\n${text ?? ""}`);
  }
  const rule = `\n\n${"-".repeat(80)}\n\n`;
  return `This extension contains the following third-party software.${rule}${[...entries.keys()]
    .sort()
    .map((key) => entries.get(key))
    .join(rule)}\n`;
}

if (!existsSync(join(here, "dist/webview/main.js"))) throw Error("Build the extension first");
for (const file of ["LICENSE", "NOTICE"]) copyFileSync(join(here, "../..", file), join(here, file));
writeFileSync(join(here, "THIRD-PARTY-NOTICES.txt"), notices());

const base = `https://github.com/ahmz1833/raasta/raw/vscode-v${version}/apps/vscode/`;
await createVSIX({
  cwd: here,
  packagePath: join(here, `dist/raasta-vscode-${version}.vsix`),
  dependencies: false,
  // Pictures in the store must match the released version, not the latest commit.
  baseImagesUrl: base,
  baseContentUrl: base.replace("/raw/", "/blob/"),
});
