# Releasing Raasta

One release covers all six public packages. The private apps follow main. The [Release workflow](https://github.com/ahmz1833/raasta/actions/workflows/release.yml) runs on demand and publishes to GitHub only. It needs permission to write the release commit to main and create an annotated tag. No npm credentials are used.

## Maintainer or agent procedure

After the intended pull requests have merged, run these commands from a clean main checkout with an authenticated GitHub CLI.

```sh
git switch main
git pull --ff-only --tags
pnpm release:plan
pnpm release
```

The preview reads local history and makes no edits. `pnpm release` dispatches the workflow against **remote main**. You can also use **Actions → Release → Run workflow**, select main and leave the bump on `auto`. Check the run result and the published assets before reporting success. Pull main again to pick up the release commit.

## Version policy

The planner reads commits since the highest reachable stable `vX.Y.Z` tag. It checks that the public package versions match that tag. Before the first release it uses the existing package version and all commits. No new changes means no new version or tag.

| Signal in Git history                                                                | Increment | Example starting at 1.4.8 |
| ------------------------------------------------------------------------------------ | --------- | ------------------------- |
| `fix:`, `perf:`, maintenance or an unclassified change                               | Patch     | 1.4.9                     |
| `feat:` or `feat(scope):`                                                            | Minor     | 1.5.0                     |
| A conventional header with `!`, or a `BREAKING CHANGE:` or `BREAKING-CHANGE:` footer | Major     | 2.0.0                     |

The highest increment wins. These rules also apply below 1.0. Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) to express intent and [SemVer](https://semver.org/) for the resulting version. The script reads the committed subject, body and ordinary GitHub merge titles. It cannot infer API compatibility from a diff. Check the final squash title and breaking-change footer when merging.

For an intentional override, preview with `pnpm release:plan --bump=minor`, then use `gh workflow run release.yml --ref main -f bump=minor`. The available choices are `auto`, `patch`, `minor` and `major`.

## What happens in Actions

1. Run the shared CI workflow on the selected revision with read-only access. This covers type checks, unit and release tests, package checks, Chromium, Firefox and site tests.
2. In a separate job, calculate the version, update public manifests and move optional highlights from `## Unreleased` into a dated changelog entry. Group commits by impact and link the comparison when a previous tag exists.
3. Build the versioned packages with the frozen lockfile. Verify bundled declarations, license, notices and internal dependency versions. Package the six tarballs, installation instructions, ZIP and SHA-256 checksums.
4. Push the release commit and annotated tag atomically. A concurrent change to main prevents the push. Create a [draft GitHub release](https://cli.github.com/manual/gh_release_create), upload all assets, then publish.

## Recovery

If main moved before the push, review the new commits and dispatch a fresh run. If the tag was pushed but publication failed, **rerun the failed job in the original workflow run**. It checks the tag's parent and package versions before resuming and leaves a published release alone. Never move a published tag. Correct a published defect with a new patch.

For a local packaging check on Linux with Bash, jq, zip and GNU coreutils, run `pnpm build` followed by `bash scripts/bundle-release.sh "$(node -p 'require("./packages/core/package.json").version')"`. Check the artifacts under `dist/release/`. This step does not push or publish anything.
