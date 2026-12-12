# Install a Raasta release

Download `raasta-vX.Y.Z.zip` from [GitHub Releases](https://github.com/ahmz1833/raasta/releases/latest). Pick the package bundle, which includes the compiled ESM packages. GitHub's automatic source archives require a build.

Extract the ZIP alongside your application. The commands below assume your current directory contains your application's `package.json` and the extracted folder is `../raasta-packages`. Keep the package files available to build machines that use the lockfile. Use one version for every Raasta package.

## Check the download

On Linux, run `(cd ../raasta-packages && sha256sum -c SHA256SUMS)`. On macOS use `shasum -a 256 -c SHA256SUMS` in the extracted folder. The separate `SHA256SUMS` release asset also lists the ZIP digest.

## Browser editor and Web Component

Raasta ships ES modules for a bundler such as Vite. Install the five packages together so npm can resolve the exact internal versions locally. The math parser requests an older KaTeX dependency. Set the same override as the Raasta workspace before installation. If your application already defines that override, review it before changing it.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install ../raasta-packages/raasta-core-*.tgz \
  ../raasta-packages/raasta-renderer-*.tgz \
  ../raasta-packages/raasta-source-*.tgz \
  ../raasta-packages/raasta-wysiwyg-*.tgz \
  ../raasta-packages/raasta-editor-*.tgz
npm ls katex
```

## React

For an application with React and React DOM 18 or later, use this installation sequence to include the wrapper.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install ../raasta-packages/*.tgz
```

For server rendering alone, install the core and renderer tarballs together with the same override. See the [quick start](https://github.com/ahmz1833/raasta#quick-start) and [integration examples](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md).

## Building from a checkout

Use the Node and pnpm versions specified in the root manifest. From the repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
mkdir -p ../raasta-packages
pnpm -r --filter './packages/*' pack --pack-destination "$PWD/../raasta-packages"
```

Keep the extracted `LICENSE` and `NOTICE` with redistributions. The release source is available from the matching Git tag.
