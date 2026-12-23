// Installs the packed @raasta/* packages with npm, as a user would. The extension is then built from
// them with `esbuild.mjs --packed`, so a file missing from a package fails here and not in someone's app.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [from = "../../dist/release", to = "dist-packed"] = process.argv.slice(2);
const target = resolve(to);
const packages = Object.fromEntries(
  readdirSync(from)
    .map((file) => [/^raasta-([a-z]+)-\d.*\.tgz$/.exec(file)?.[1], file])
    .filter(([name]) => name && name !== "react")
    .map(([name, file]) => [`@raasta/${name}`, `file:${resolve(from, file)}`]),
);
if (!packages["@raasta/editor"]) throw Error(`No packed packages in ${from}. Run scripts/bundle-release.sh first.`);

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
writeFileSync(
  join(target, "package.json"),
  JSON.stringify({
    private: true,
    dependencies: packages,
    // Without this, npm looks up the same versions in the registry, where they may not exist yet.
    overrides: { ...packages, "micromark-extension-math": { katex: "^0.19.1" } },
  }),
);
execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: target, stdio: "inherit" });
