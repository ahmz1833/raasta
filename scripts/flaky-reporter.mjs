import { appendFileSync } from "node:fs";
import { relative } from "node:path";

const escapeMessage = (text) => text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
const escapeProperty = (text) => escapeMessage(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
const escapeCell = (text) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

/** Playwright reporter that makes tests passing only on a retry visible on GitHub. */
export default class FlakyReporter {
  onBegin(_config, suite) {
    this.suite = suite;
  }

  onEnd() {
    const flaky = this.suite.allTests().filter((test) => test.outcome() === "flaky");
    if (flaky.length === 0) return;

    const root = process.env.GITHUB_WORKSPACE ?? process.cwd();
    const rows = flaky.map((test) => {
      const file = relative(root, test.location.file);
      const title = test.titlePath().slice(3).join(" › ");
      const project = test.parent.project()?.name;
      return { file, line: test.location.line, name: project ? `[${project}] ${title}` : title };
    });

    for (const { file, line, name } of rows) {
      console.log(
        `::warning file=${escapeProperty(file)},line=${line},title=Passed only on retry::${escapeMessage(name)}`,
      );
    }
    append("GITHUB_STEP_SUMMARY", [
      "### Tests that passed only on retry",
      "",
      "| Test | Location |",
      "| --- | --- |",
      ...rows.map(({ file, line, name }) => `| ${escapeCell(name)} | \`${file}:${line}\` |`),
      "",
    ]);
    append("GITHUB_OUTPUT", ["flaky=true"]);
  }

  printsToStdio() {
    return false;
  }
}

function append(variable, lines) {
  const path = process.env[variable];
  if (path) appendFileSync(path, `${lines.join("\n")}\n`);
}
