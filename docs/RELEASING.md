# Releasing Raasta

Raasta has three parts with their own version, changelog and tags. [release-please](https://github.com/googleapis/release-please) keeps a release pull request open for each part that has something to release. **Merging that pull request is the release.** Nothing else publishes, and nobody pushes to `main` directly.

| Part              | Folder        | Tag             | Published by                                                    | Goes to                                     |
| ----------------- | ------------- | --------------- | --------------------------------------------------------------- | ------------------------------------------- |
| Library           | `packages`    | `vX.Y.Z`        | [`release.yml`](../.github/workflows/release.yml)               | GitHub and npm                              |
| VS Code extension | `apps/vscode` | `vscode-vX.Y.Z` | [`vscode-release.yml`](../.github/workflows/vscode-release.yml) | GitHub, Visual Studio Marketplace, Open VSX |
| Raasta Notes      | `apps/notes`  | `notes-vX.Y.Z`  | [`notes-release.yml`](../.github/workflows/notes-release.yml)   | GitHub and the container registry           |

The site, documentation and Workbench have no version. They follow `main`.

## From a pull request to a release

1. Pull requests are squash merged, so the pull request title becomes the commit on `main`. A title of type `feat`, `fix`, `perf` or `revert` also becomes a changelog line in every part whose folder the pull request changes. Other types, such as `docs`, `test` and `chore`, do not cause a release.
2. After each push to `main`, [`release-please.yml`](../.github/workflows/release-please.yml) updates the release pull requests. Each one shows the next version and its changelog.
3. To release, press **Approve workflows to run** in the pull request, because GitHub holds back CI on pull requests opened by a workflow. Merge it when CI passes. The same workflow then creates the tag and a draft GitHub release, and starts that part's publishing workflow on the tag. The workflow runs CI again, attaches the files, makes the release public and publishes it to the registry or stores.

VS Code and Notes contain the library. A library release therefore changes `raastaLibrary` in their `package.json`, which opens their release pull requests too. Release the library first, so that the changelogs of the apps mention everything they contain.

### Versions

A release raises only the patch version, whatever it contains. To release a minor or major version, choose it yourself: add this to the description of a pull request, before or after merging it.

```text
BEGIN_COMMIT_OVERRIDE
feat(editor): find and replace box for every mode

Release-As: 1.1.0
END_COMMIT_OVERRIDE
```

It counts for every part whose folder the pull request changes. Always do this for a breaking change, because npm and its users expect a new major version. Mark the change with `!`, as in `feat(core)!: ...`, and the release pull request shows it under **BREAKING CHANGES**.

### Changelog text

When the title is not enough, write the changelog lines in the pull request description. They replace the title. You can also add or correct them after merging.

```text
BEGIN_COMMIT_OVERRIDE
fix(source): keep the gutter on the selected side

fix(source): show the selection on a line with a solid background
END_COMMIT_OVERRIDE
```

### A new part

Add its folder to [`release-please.json`](../.github/release-please.json) with a `component` name, and its current version to [`release-manifest.json`](../.github/release-manifest.json). Create `.github/workflows/NAME-release.yml` for the same name, modeled on `notes-release.yml`. If the part contains the library, add its `package.json` to the library's `extra-files`.

## npm configuration

The initial v0.4.0 packages were published from the GitHub archives. Routine releases need no local npm login, npm token or per-release approval.

- In GitHub **Settings → Environments**, restrict the `npm` environment to tags `v[0-9]*`. Keep the environment name in sync with the workflow and npm.
- On npm, configure each public package under **Settings → Trusted publishing → GitHub Actions**. Use owner `ahmz1833`, repository `raasta`, workflow filename `release.yml`, environment `npm` and allow direct `npm publish`. Keep the repository URL in each package manifest in sync. No npm secret belongs in Actions.
- Set `gh variable set NPM_PUBLISH_ENABLED --body true --repo ahmz1833/raasta` after trust is configured. Set it to `false` for GitHub-only releases.
- [New trust configurations expire](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry) unless their first successful automated publish completes within two days. Create them near the next release. Recreate any expired trust before retrying.

For a new package, first update the package list in `scripts/publish-npm.mjs`, its tests and the installation guide. An authorized npm maintainer must [publish the package once](https://docs.npmjs.com/cli/v11/commands/npm-trust/) before assigning trust. Use an account with two-factor authentication, verify the release checksums and publish only the new package’s compiled tarball with `npm publish ./raasta-NAME-X.Y.Z.tgz --access public --ignore-scripts`. Then configure trust in the UI or with the npm CLI.

```sh
npm trust github @raasta/NAME --repo ahmz1833/raasta --file release.yml --env npm --allow-publish
npm trust list @raasta/NAME
```

## Store configuration

Both stores accept a GitHub Actions run as the publisher, so no long-lived token is stored.

1. In GitHub **Settings → Environments**, create `vscode` and restrict it to tags `vscode-v[0-9]*`.
2. On the [Marketplace publisher page](https://marketplace.visualstudio.com/manage/publishers/ahmz1833), open **Trusted Publishing → Create**. Use owner `ahmz1833`, repository `raasta`, workflow `vscode-release.yml` and environment `vscode`. Then run `gh variable set VSCE_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`.
3. For Open VSX, [create an Eclipse account](https://accounts.eclipse.org/user/register) with your GitHub username in its profile. Sign in to [open-vsx.org](https://open-vsx.org) with GitHub, connect the Eclipse account in your profile and accept the Publisher Agreement.
4. Create a [token](https://open-vsx.org/user-settings/tokens), then the namespace with `pnpm --filter ./apps/vscode exec ovsx create-namespace ahmz1833`, which asks for the token. [Claim the namespace](https://github.com/EclipseFdn/open-vsx.org/issues/new/choose) to become its verified owner.
5. Open VSX accepts a trusted publisher only for an extension that exists. For the first version, store the token with `gh secret set OVSX_PAT --env vscode --repo ahmz1833/raasta` and run `gh variable set OVSX_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`.
6. After the first version is public and the namespace is yours, add the trusted publisher under **Settings → Trusted Publishers** with the same values as in step 2. Then delete the secret and the token.

For a local package, run `bash scripts/bundle-vscode.sh`. The `.vsix` is written to `dist/vscode/`.

## Notes configuration

The Notes image is the one that CI tested in Chromium. It goes to `ghcr.io/ahmz1833/raasta-notes:X.Y.Z`, and the newest version also gets the `latest` tag.

Create the `notes` environment under **Settings → Environments** and restrict it to tags `notes-v[0-9]*`. Enable publishing with `gh variable set GHCR_PUBLISH_ENABLED --body true --repo ahmz1833/raasta`. The workflow uses the GitHub Actions token. If the GHCR package already exists, grant this repository write access under the package's **Manage Actions access** settings. CI keeps the image for 14 days, so rerun a failed registry job within that time.

## GitHub configuration

- **Settings → Actions → General:** allow GitHub Actions to create pull requests.
- **Settings → General → Pull Requests:** allow only squash merging, with the pull request title as the commit message.
- **Settings → Rules:** `main` accepts changes only through a pull request with the check **All checks passed**, without exceptions. A new CI job belongs in the `needs` of that check.

## Recovery

Rerun the failed job in its original run. A release that is already public keeps its files, and versions that npm or a store already has are skipped. The npm job refuses files that differ from the published ones. Never move a published tag. Correct a published defect with a new patch.

If no publishing workflow started for a tag, or the run is too old to rerun, start it on that tag:

```sh
gh workflow run release.yml --ref v0.10.1
gh workflow run vscode-release.yml --ref vscode-v0.6.1
gh workflow run notes-release.yml --ref notes-v0.1.1
```

For an npm OIDC error, check the exact repository, environment, filename, direct publish permission and trust expiry for the affected package. For delayed registry availability, check `npm view @raasta/editor@X.Y.Z dist.integrity` before retrying.

To inspect an existing GitHub release locally, use Node 24, a recent npm CLI, GitHub CLI and tar. Replace the example version with the release under investigation. The default command is read-only and runs `npm publish --dry-run` for missing versions.

```sh
version=0.4.0
assets="$(mktemp -d)"
gh release download "v$version" --repo ahmz1833/raasta --dir "$assets" --pattern '*.tgz' --pattern SHA256SUMS
node scripts/publish-npm.mjs "$version" "$assets"
```

For a local packaging check on Linux with Bash, jq, zip and GNU coreutils, run `pnpm build` followed by `bash scripts/bundle-release.sh "$(node -p 'require("./packages/core/package.json").version')"`. Check the artifacts under `dist/release/`. This step does not push or publish anything.
