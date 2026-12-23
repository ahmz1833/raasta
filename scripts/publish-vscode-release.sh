#!/usr/bin/env bash
# Pushes the version commit and tag of the VS Code extension, then publishes its GitHub release.
set -euo pipefail
version="${1:?Expected an extension version}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$GITHUB_REF" == refs/heads/main ]]
tag="vscode-v$version"
files=(apps/vscode/package.json apps/vscode/CHANGELOG.md)
vsix="dist/vscode/raasta-vscode-$version.vsix"
gh auth setup-git
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git fetch origin main --tags
if git show-ref --verify --quiet "refs/tags/$tag"; then
  # A retry may resume the same release after Git accepted the push but an upload failed.
  [[ "$(git rev-parse "$tag^")" == "$GITHUB_SHA" ]]
  [[ "$(git log -1 --format=%s "$tag")" == "chore(release): $tag" ]]
  git diff --exit-code "$tag" -- apps/vscode/package.json
else
  [[ "$(git rev-parse FETCH_HEAD)" == "$GITHUB_SHA" ]]
  git add "${files[@]}"
  git commit -m "chore(release): $tag"
  git tag -a "$tag" -m "Raasta for VS Code $version"
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
fi

if draft="$(gh release view "$tag" --json isDraft --jq .isDraft)"; then
  if [[ "$draft" == false ]]; then
    # The stores must get the file that is already public, not a rebuild of it.
    gh release download "$tag" --pattern '*.vsix' --dir dist/vscode --clobber
    echo "$tag is already published."
    exit 0
  fi
else
  gh release create "$tag" --verify-tag --title "Raasta for VS Code $version" --notes-file dist/release-notes.md --draft
fi
gh release upload "$tag" "$vsix" --clobber
# The repository's latest release stays the library's.
gh release edit "$tag" --draft=false --latest=false
