#!/usr/bin/env bash
# Builds dist/vscode/raasta-vscode-X.Y.Z.vsix from the packed npm packages, not from the workspace sources.
set -euo pipefail
pnpm build
bash scripts/bundle-release.sh "$(node -p 'require("./packages/core/package.json").version')"
cd apps/vscode
node scripts/install-packed.mjs ../../dist/release dist-packed
node esbuild.mjs --production --packed dist-packed
node scripts/package.mjs
mkdir -p ../../dist/vscode
cp "dist/raasta-vscode-$(node -p 'require("./package.json").version').vsix" ../../dist/vscode/
