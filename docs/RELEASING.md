# Releasing Raasta

One [Release workflow](https://github.com/ahmz1833/raasta/actions/workflows/release.yml) run versions all six public packages, creates a GitHub release and publishes its exact tarballs to npm. The private site and Workbench follow main. Only a manual dispatch from main can release. Merging a pull request alone does not publish packages.

## Maintainer or agent procedure

After the intended pull requests have merged, run these commands from a clean main checkout with an authenticated GitHub CLI.

```sh
git switch main
git pull --ff-only --tags
pnpm release:plan
pnpm release
```

The preview reads local history and makes no edits. `pnpm release` dispatches the workflow against **remote main**. You can also use **Actions → Release → Run workflow**, select main and leave the bump on `auto`. Check the GitHub assets and the **Publish packages to npm** job before reporting success. A skipped npm job means no npm versions were published in that run. Pull main again to pick up the release commit.

## Version policy

The planner reads commits since the highest reachable stable `vX.Y.Z` tag. It leaves out commits that belong only to the VS Code extension or Raasta Notes. It checks that the public package versions match that tag. Before the first release it uses the existing package version and all commits. No new changes means no new version or tag.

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
5. With the repository variable `NPM_PUBLISH_ENABLED=true`, a GitHub-hosted job in the `npm` environment downloads the released tarballs. It checks the SHA-256 manifest against the GitHub job output, verifies the package names, versions and dependency order, and checks for existing versions on npm.
6. Publish core, renderer, source, WYSIWYG, editor and React in that order. The job uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) with OIDC and automatic provenance. It runs no dependency installation or package lifecycle scripts, and gets only `contents: read` and `id-token: write`. It waits for the public registry to return matching SHA-512 integrity values.

## Registry configuration

The initial v0.4.0 packages were published from the GitHub archives. Routine releases need no local npm login, npm token or per-release approval. The GitHub release job needs permission to push the version commit to main and create an annotated tag.

- In GitHub **Settings → Environments**, restrict the `npm` environment to the `main` branch. Keep the environment name in sync with the workflow and npm.
- On npm, configure each public package under **Settings → Trusted publishing → GitHub Actions**. Use owner `ahmz1833`, repository `raasta`, workflow filename `release.yml`, environment `npm` and allow direct `npm publish`. Keep the repository URL in each package manifest in sync. No npm secret belongs in Actions.
- Set `gh variable set NPM_PUBLISH_ENABLED --body true --repo ahmz1833/raasta` after trust is configured. Set it to `false` for GitHub-only releases.
- [New trust configurations expire](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry) unless their first successful automated publish completes within two days. Create them near the next release. Recreate any expired trust before retrying.

For a new package, first update the package list in `scripts/publish-npm.mjs`, its tests and the installation guide. An authorized npm maintainer must [publish the package once](https://docs.npmjs.com/cli/v11/commands/npm-trust/) before assigning trust. Use an account with two-factor authentication, verify the release checksums and publish only the new package’s compiled tarball with `npm publish ./raasta-NAME-X.Y.Z.tgz --access public --ignore-scripts`. Then configure trust in the UI or with the npm CLI.

```sh
npm trust github @raasta/NAME --repo ahmz1833/raasta --file release.yml --env npm --allow-publish
npm trust list @raasta/NAME
```

## Recovery

If main moved before the push, review the new commits and dispatch a fresh run. If the tag was pushed but publication failed, **rerun the failed job in the original workflow run**. It checks the tag's parent and package versions before resuming and leaves a published release alone. Never move a published tag. Correct a published defect with a new patch.

If only npm publication failed, rerun the failed npm job in that same run. It downloads the original GitHub assets, skips versions with matching integrity and refuses conflicting bytes. A new dispatch can produce a different version or no changes. For an OIDC error, check the exact repository, environment, filename, direct publish permission and trust expiry for the affected package. For delayed registry availability, check `npm view @raasta/editor@X.Y.Z dist.integrity` before retrying.

To inspect an existing GitHub release locally, use Node 24, a recent npm CLI, GitHub CLI and tar. Replace the example version with the release under investigation. The default command is read-only and runs `npm publish --dry-run` for missing versions.

```sh
version=0.4.0
assets="$(mktemp -d)"
gh release download "v$version" --repo ahmz1833/raasta --dir "$assets" --pattern '*.tgz' --pattern SHA256SUMS
node scripts/publish-npm.mjs "$version" "$assets"
```

For a local packaging check on Linux with Bash, jq, zip and GNU coreutils, run `pnpm build` followed by `bash scripts/bundle-release.sh "$(node -p 'require("./packages/core/package.json").version')"`. Check the artifacts under `dist/release/`. This step does not push or publish anything.

## VS Code extension

The extension in `apps/vscode` has its own version, `apps/vscode/CHANGELOG.md` and `vscode-vX.Y.Z` tags. Preview and start its release from main.

```sh
node scripts/release.mjs --target=vscode
gh workflow run vscode-release.yml --ref main
```

A commit counts for the extension only when it changes nothing outside `apps/vscode` and the lockfile, or when it has the scope `vscode` and leaves `packages/` alone. Everything else counts for the library, and a commit that changes both the extension and other files counts for both. Keep library changes in commits of their own, and merge a pull request that has both without squashing. A changed library since the last extension release is a patch release of the extension, because the extension contains a copy of it. The first release uses the version already in the manifest.

The [workflow](https://github.com/ahmz1833/raasta/actions/workflows/vscode-release.yml) runs the shared CI, which tests the packaged extension in the oldest supported and the current VS Code. It then builds the `.vsix` from the packed npm packages, pushes the version commit and tag, and publishes a GitHub release that does not replace the library's as the latest one. Finally it sends that same file to both stores. If a store fails, rerun its job in the original run. A version that a store already has is skipped.

### Store configuration

Both stores accept a GitHub Actions run as the publisher, so no long-lived token is stored.

1. In GitHub **Settings → Environments**, create `vscode` and restrict it to the `main` branch.
2. On the [Marketplace publisher page](https://marketplace.visualstudio.com/manage/publishers/ahmz1833), open **Trusted Publishing → Create**. Use owner `ahmz1833`, repository `raasta`, workflow `vscode-release.yml` and environment `vscode`. Then run `gh variable set VSCE_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`.
3. For Open VSX, [create an Eclipse account](https://accounts.eclipse.org/user/register) with your GitHub username in its profile. Sign in to [open-vsx.org](https://open-vsx.org) with GitHub, connect the Eclipse account in your profile and accept the Publisher Agreement.
4. Create a [token](https://open-vsx.org/user-settings/tokens), then the namespace with `pnpm --filter ./apps/vscode exec ovsx create-namespace ahmz1833`, which asks for the token. [Claim the namespace](https://github.com/EclipseFdn/open-vsx.org/issues/new/choose) to become its verified owner.
5. Open VSX accepts a trusted publisher only for an extension that exists. For the first version, store the token with `gh secret set OVSX_PAT --env vscode --repo ahmz1833/raasta` and run `gh variable set OVSX_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`.
6. After the first version is public and the namespace is yours, add the trusted publisher under **Settings → Trusted Publishers** with the same values as in step 2. Then delete the secret and the token.

For a local package, run `bash scripts/bundle-vscode.sh`. The `.vsix` is written to `dist/vscode/`.

## Raasta Notes

Notes has its own version in `apps/notes/package.json`, its own `apps/notes/CHANGELOG.md` and `notes-vX.Y.Z` tags. Preview and start a release from main.

```sh
node scripts/release.mjs --target=notes
gh workflow run notes-release.yml --ref main -f bump=auto
```

Changes confined to `apps/notes` and the root lockfile or workspace manifest count for Notes. Commits with the `notes` scope can also cover shared tooling. A commit that changes both Notes and `packages/` counts for both releases. Changes to `packages/` since the last Notes tag also trigger a Notes patch release for the bundled library. The first automatic release uses the version already in the Notes manifest.

The workflow runs shared CI and saves the Notes Docker image tested in Chromium. It then pushes the Notes version commit and tag together and publishes a GitHub release. The library keeps the repository's latest GitHub release designation. The registry job loads `notes.tar` from the same run and pushes `ghcr.io/ahmz1833/raasta-notes:X.Y.Z`. The newest Notes tag also gets the `latest` image tag. [Notes release workflow](https://github.com/ahmz1833/raasta/actions/workflows/notes-release.yml)

Create the `notes` environment under **Settings → Environments** and restrict it to `main`. Enable registry publication with `gh variable set GHCR_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`. The workflow uses the GitHub Actions token to publish. If the GHCR package already exists, grant this repository write access under the package's **Manage Actions access** settings.

If the GitHub release job fails after pushing the tag, rerun it in the original run. If only GHCR fails, rerun the registry job in that run while its tested image artifact is still available. Shared CI retains the artifact for 14 days.
