import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const repo = "https://github.com/ahmz1833/raasta";
const read = (file) => readFileSync(file, "utf8");
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const levels = ["patch", "minor", "major"];
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function classify(subject, body = "") {
  const header = /^([a-z]+)(?:\([^)]+\))?(!)?:\s+(.+)$/i.exec(subject);
  const type = header?.[1].toLowerCase();
  if (header?.[2] || /^BREAKING[ -]CHANGE:\s+\S/m.test(body)) return "major";
  return type === "feat" ? "minor" : "patch";
}

export function bumpVersion(current, bump) {
  if (!stable.test(current) || !levels.includes(bump))
    throw Error("Expected a stable version and patch, minor or major");
  const [major, minor, patch] = current.split(".").map(Number);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** Each release target has its own version, tag and changelog. */
export const targets = {
  library: { prefix: "v", changelog: "CHANGELOG.md" },
  vscode: { prefix: "vscode-v", changelog: "apps/vscode/CHANGELOG.md", directory: "apps/vscode/" },
  notes: { prefix: "notes-v", changelog: "apps/notes/CHANGELOG.md", directory: "apps/notes/" },
};

const apps = ["vscode", "notes"];
const appScope = (title) => /^[a-z]+\((vscode|notes)\)!?:/i.exec(title)?.[1].toLowerCase();
const isAppFile = (target, file) => file.startsWith(targets[target].directory);

/** Which releases a commit belongs to, from the files it changes. */
export function targetsOf(title, files) {
  // These can change with a dependency of just one app.
  const own = files.filter((file) => !["pnpm-lock.yaml", "pnpm-workspace.yaml"].includes(file));
  const changed = apps.filter((target) => own.some((file) => isAppFile(target, file)));
  const scope = appScope(title);
  if (scope && !own.some((file) => file.startsWith("packages/"))) {
    return apps.filter((target) => target === scope || changed.includes(target));
  }
  if (changed.length && own.every((file) => changed.some((target) => isAppFile(target, file)))) return changed;
  return ["library", ...changed];
}

function filesOf(hash, parents) {
  const [first] = parents.split(" ");
  return git(...(first ? ["diff", "--name-only", "-z", first, hash] : ["show", "--name-only", "-z", "--format=", hash]))
    .split("\0")
    .filter(Boolean);
}

function changesSince(tag, target) {
  const raw = git("log", "-z", "--format=%H%x00%P%x00%s%x00%b", tag ? `${tag}..HEAD` : "HEAD");
  const fields = raw.split("\0");
  const entries = [];
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [hash, parents, subject, body] = fields.slice(i, i + 4);
    const merge = parents.includes(" ");
    // GitHub's ordinary merge commits put the PR title in the body. Keep its release signal.
    const title = merge && /^Merge pull request #/.test(subject) ? body.split("\n")[0] : subject;
    const level = classify(title, body);
    if (merge && level === "patch" && /^Merge /.test(title)) continue;
    if (/^chore\(release\): /.test(title)) continue;
    // For an app-scoped merge, count the PR title for the app. Its commits are classified individually.
    const scope = merge && appScope(title);
    const owners = scope ? [scope] : targetsOf(title, filesOf(hash, parents));
    if (!owners.includes(target)) continue;
    entries.push({ hash, title, level });
  }
  return entries;
}

/** Apps ship the library, so package changes can trigger an app release. */
function bundledLibrary(tag) {
  if (!tag || !git("diff", "--name-only", tag, "HEAD", "--", "packages").trim()) return [];
  const { version } = JSON.parse(read("packages/editor/package.json"));
  const hash = git("log", "-1", "--format=%H", "--", "packages").trim();
  return [{ hash, title: `Update the bundled Raasta library (${version})`, level: "patch" }];
}

function notesFor(changes, tag, nextTag) {
  const groups = new Map(["Breaking changes", "Features", "Fixes", "Other changes"].map((key) => [key, []]));
  for (const { hash, title, level } of changes) {
    const group =
      level === "major"
        ? "Breaking changes"
        : level === "minor"
          ? "Features"
          : /^fix[(:]/i.test(title)
            ? "Fixes"
            : "Other changes";
    // Contributor text is data, never a shell command or raw markup.
    const label = title
      .replace(/^[\w-]+(?:\([^)]+\))?!?:\s+/, "")
      .replace(/[\\`*_[\]<>~]/g, "\\$&")
      .replace(/@/g, "&#64;");
    groups.get(group).push(`- ${label} ([${hash.slice(0, 7)}](${repo}/commit/${hash}))`);
  }
  const sections = [...groups]
    .filter(([, items]) => items.length)
    .map(([name, items]) => `### ${name}\n\n${items.join("\n")}`);
  if (tag) sections.push(`[Full comparison](${repo}/compare/${tag}...${nextTag})`);
  return sections.join("\n\n");
}

export function prepare(bump = "auto", write = false, target = "library") {
  if (!Object.hasOwn(targets, target)) throw Error("Unknown release target");
  const { prefix, changelog, directory } = targets[target];
  if (bump !== "auto" && !levels.includes(bump)) throw Error("Unknown release level");
  const manifest = (path) => ({ path, json: JSON.parse(read(path)) });
  const packages = directory
    ? [manifest(`${directory}package.json`)]
    : readdirSync("packages", { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => manifest(`packages/${d.name}/package.json`))
        .filter((p) => !p.json.private);
  const current = packages[0].json.version;
  if (!stable.test(current) || packages.some((p) => p.json.version !== current))
    throw Error("Workspace package versions must match");
  const tag = git("tag", "--merged", "HEAD", "--sort=-version:refname", "--list", `${prefix}*`)
    .split("\n")
    .find((t) => stable.test(t.slice(prefix.length)));
  if (tag && tag !== `${prefix}${current}`) throw Error(`Latest tag ${tag} does not match workspace ${current}`);
  const changes = [...changesSince(tag, target), ...(directory ? bundledLibrary(tag) : [])];
  if (!changes.length) return null;
  const automatic = levels[Math.max(...changes.map((c) => levels.indexOf(c.level)))];
  const level = bump === "auto" ? automatic : bump;
  // Each app's manifest already holds its first version.
  const version = directory && !tag && bump === "auto" ? current : bumpVersion(current, level);
  const nextTag = `${prefix}${version}`;
  const log = read(changelog);
  const marker = "## Unreleased\n";
  const start = log.indexOf(marker);
  if (start === -1 || log.includes(`## [${nextTag}]`)) throw Error("Unexpected changelog format or duplicate version");
  const rest = log.slice(start + marker.length);
  const idx = rest.search(/^## /m);
  const highlights = (idx === -1 ? rest : rest.slice(0, idx)).trim();
  const previous = idx === -1 ? "" : rest.slice(idx);
  const details = notesFor(changes, tag, nextTag);
  const notes = highlights
    ? `${highlights}\n\n<details>\n<summary>Commit history</summary>\n\n${details}\n\n</details>`
    : details;
  if (write) {
    const date = new Date().toISOString().slice(0, 10);
    const heading = `## [${nextTag}](${repo}/releases/tag/${nextTag}) — ${date}`;
    const logEntry = `${heading}\n\n${notes}\n\n${previous}`.trimEnd();
    writeFileSync(changelog, log.slice(0, start) + marker + "\n" + logEntry + "\n");
    for (const { path, json } of packages) {
      json.version = version;
      writeFileSync(path, JSON.stringify(json, null, 2) + "\n");
    }
    mkdirSync("dist", { recursive: true });
    writeFileSync("dist/release-notes.md", notes + "\n");
  }
  return { version, tag: nextTag, level, notes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      bump: { type: "string", default: "auto" },
      write: { type: "boolean", default: false },
      target: { type: "string", default: "library" },
    },
  });
  const plan = prepare(values.bump, values.write, values.target);
  console.log(plan ? `${plan.tag} (${plan.level})\n\n${plan.notes}` : "No changes since the last release.");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${plan?.version ?? ""}\n`);
}
