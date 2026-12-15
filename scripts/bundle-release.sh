#!/usr/bin/env bash
set -euo pipefail
version="${1:?Expected a package version}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
mkdir -p dist
stage="$(mktemp -d "$PWD/dist/bundle.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
packages="$stage/raasta-packages"
mkdir -p "$packages/docs"
for manifest in packages/*/package.json; do
  jq -e '.private != true' "$manifest" >/dev/null || continue
  pnpm --dir "$(dirname "$manifest")" pack --pack-destination "$packages" >/dev/null
  file="raasta-$(basename "$(dirname "$manifest")")-$version.tgz"
  echo "Verifying $file"
  tar -tzf "$packages/$file" > "$stage/contents"
  for entry in README.md dist/LICENSE dist/NOTICE dist/index.js dist/index.d.ts; do
    grep -Fxq "package/$entry" "$stage/contents"
  done
  tar -xOzf "$packages/$file" package/dist/LICENSE | cmp - LICENSE
  tar -xOzf "$packages/$file" package/dist/NOTICE | cmp - NOTICE
  tar -xOzf "$packages/$file" package/package.json | jq -e --arg version "$version" '
    .version == $version and .license == "GPL-3.0-only" and
    ([.dependencies // {} | to_entries[] | select(.key | startswith("@raasta/")) | .value] | all(. == $version))
  ' >/dev/null
done
cp LICENSE NOTICE README.md CHANGELOG.md docs/INSTALL.md "$packages/"
cp -R docs/images "$packages/docs/"
(
  cd "$packages"
  sha256sum ./*.tgz > SHA256SUMS
  cd ..
  zip -qr "raasta-v$version.zip" raasta-packages
  sha256sum "raasta-v$version.zip" > SHA256SUMS
  cat raasta-packages/SHA256SUMS >> SHA256SUMS
)
mkdir -p dist/release
cp "$stage/raasta-v$version.zip" "$stage/SHA256SUMS" "$packages/"*.tgz dist/release/
