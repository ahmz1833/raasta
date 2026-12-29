#!/usr/bin/env bash
set -euo pipefail
title="${1:?Expected a release title}"
latest="${2:?Expected true or false}"
shift 2
tag="$GITHUB_REF_NAME"
if [[ "$(gh release view "$tag" --json isDraft --jq .isDraft)" == false ]]; then
  # npm and the stores must get the files that are already public, not a rebuild of them.
  for file in "$@"; do
    gh release download "$tag" --pattern "$(basename "$file")" --dir "$(dirname "$file")" --clobber
  done
  echo "$tag is already published."
  exit 0
fi
if (($#)); then gh release upload "$tag" "$@" --clobber; fi
gh release edit "$tag" --title "$title" --draft=false --latest="$latest"
