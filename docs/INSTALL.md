# Install Raasta

Choose the package your application imports. Raasta ships ES modules and TypeScript declarations. Use an ES module bundler such as Vite for browser apps. All six packages are public on npm and require no sign-in to install.

| Use case                                    | npm                            | pnpm                        |
| ------------------------------------------- | ------------------------------ | --------------------------- |
| JavaScript, TypeScript or `<raasta-editor>` | `npm install @raasta/editor`   | `pnpm add @raasta/editor`   |
| React and React DOM 18+                     | `npm install @raasta/react`    | `pnpm add @raasta/react`    |
| Server HTML or browser previews             | `npm install @raasta/renderer` | `pnpm add @raasta/renderer` |
| Parsing, serialization and BiDi utilities   | `npm install @raasta/core`     | `pnpm add @raasta/core`     |

The editor includes both editing engines and re-exports the core API. The React wrapper installs the editor automatically. Add a direct dependency for every package you import, including `@raasta/editor` if you import its static stylesheet from a React app. Lower-level integrations can also install `@raasta/source` and `@raasta/wysiwyg` separately.

## Configure KaTeX

The math parser depends on an older KaTeX line covered by [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7). The repository’s override applies only to its own workspace. Apply the same override in your application before installing any Raasta package. Check existing overrides before editing them.

With npm, run the following in the directory containing your application's root `package.json`. Substitute the package you need from the table above.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/editor
npm ls katex
```

With pnpm 12, merge this setting into the root `pnpm-workspace.yaml` and run the appropriate `pnpm add` command.

```yaml
overrides:
  "micromark-extension-math>katex": "^0.19.1"
```

## Start using Raasta

- [Mount an editor](https://github.com/ahmz1833/raasta#quick-start) in a browser app. Styles load automatically.
- [Connect a form, React app, or server renderer](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md). These examples use the public package exports.
- [Try the Lab](https://ahmz1833.github.io/raasta/lab/) to explore modes, presets and direction settings.

## Upgrade or migrate from local archives

Keep direct Raasta dependencies on the same release. Replace any `file:` entries for Raasta in your application manifest with the desired npm version, remove direct entries you only needed for local tarball resolution, and regenerate the lockfile with your package manager. Verify the result with `npm ls @raasta/core @raasta/editor` or `pnpm why @raasta/core`. Keep the old tarballs until builds using the previous lockfile have finished.

To update an app that imports both the editor and renderer, run `npm install @raasta/editor@latest @raasta/renderer@latest`. Commit the updated manifest and lockfile together.

## Install from GitHub Releases

For a pinned archive or an earlier release, download `raasta-vX.Y.Z.zip` from [GitHub Releases](https://github.com/ahmz1833/raasta/releases). GitHub’s automatic source archives require a build. Extract the package ZIP next to your app so that `../raasta-packages` contains the six tarballs. Keep those files available to machines that install from your lockfile.

On Linux, verify the extracted packages with `(cd ../raasta-packages && sha256sum -c SHA256SUMS)`. On macOS use `shasum -a 256 -c SHA256SUMS` inside the extracted folder. The separate `SHA256SUMS` release asset also lists the ZIP digest.

Apply the KaTeX override above, then install the local packages together to resolve internal versions. For the editor and Web Component, run the following.

```sh
npm install ../raasta-packages/raasta-core-*.tgz \
  ../raasta-packages/raasta-renderer-*.tgz \
  ../raasta-packages/raasta-source-*.tgz \
  ../raasta-packages/raasta-wysiwyg-*.tgz \
  ../raasta-packages/raasta-editor-*.tgz
```

For React, use `npm install ../raasta-packages/*.tgz`. For server rendering, install just the core and renderer tarballs together.

## Build from a checkout

Use the Node and pnpm versions specified in the root manifest. From the repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
mkdir -p ../raasta-packages
pnpm -r --filter './packages/*' pack --pack-destination "$PWD/../raasta-packages"
```

Keep the included `LICENSE` and `NOTICE` with redistributions. The release source is available from the matching Git tag.
