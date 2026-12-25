#!/usr/bin/env bash
set -euo pipefail
version="${1:?Expected a Notes version}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$GITHUB_REF" == refs/heads/main ]]
tag="notes-v$version"
files=(apps/notes/package.json apps/notes/CHANGELOG.md)
gh auth setup-git
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git fetch origin main --tags
if git show-ref --verify --quiet "refs/tags/$tag"; then
  # A retry may resume the same release after Git accepted the push.
  [[ "$(git rev-parse "$tag^")" == "$GITHUB_SHA" ]]
  [[ "$(git log -1 --format=%s "$tag")" == "chore(release): $tag" ]]
  git diff --exit-code "$tag" -- apps/notes/package.json
else
  [[ "$(git rev-parse FETCH_HEAD)" == "$GITHUB_SHA" ]]
  git add "${files[@]}"
  git commit -m "chore(release): $tag" -- "${files[@]}"
  git tag -a "$tag" -m "Raasta Notes $version"
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
fi

if draft="$(gh release view "$tag" --json isDraft --jq .isDraft)"; then
  if [[ "$draft" == false ]]; then
    echo "$tag is already published."
    exit 0
  fi
  gh release edit "$tag" --draft=false --latest=false
else
  gh release create "$tag" --verify-tag --title "Raasta Notes $version" --notes-file dist/release-notes.md --latest=false
fi
