# Contributing to Raasta

Thank you for your interest in contributing to Raasta!

## Prerequisites

- **Node.js** 22.18+, 24.11+, or 26+ (CI tests the latest Node 22 and Node 24)
- **pnpm** `12` (see the `packageManager` field in `package.json`; Corepack or a local pnpm 12 binary is recommended)

## Setup

```bash
git clone https://github.com/ahmz1833/raasta.git
cd raasta
pnpm install
```

Packages export their TypeScript sources (`src/*.ts`) directly during development, so no upfront build step is required to run unit tests or the workbench.

## Common Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start the `@raasta/workbench` development server |
| `pnpm typecheck` | Run TypeScript project references check (`tsc -b`) |
| `pnpm test` | Run all Vitest unit test projects once |
| `pnpm test:watch` | Run Vitest in watch mode |
| `pnpm build` | Bundle JavaScript with `tsup` and emit declarations with TypeScript 7 |
| `pnpm e2e` | Run Playwright E2E tests against the workbench (Chromium and Firefox) |
| `pnpm e2e:ui` | Open the Playwright interactive UI |
| `pnpm lint` | Check formatting with Prettier |
| `pnpm format` | Format files with Prettier |
| `pnpm changeset` | Create a new changeset for release notes and versioning |

To run unit tests for a single package:

```bash
pnpm exec vitest run --project <core|renderer|source|wysiwyg|editor|react>
```

## Architecture & Engineering Contracts

Before making changes to packages, read [`docs/CONTRACTS.md`](./docs/CONTRACTS.md). It documents the package boundaries, styling conventions (`rst-` class prefix, `@layer raasta`), DOM contract selectors, and the engine runtime contract.

## Code Rules

- **English-only code and comments**: All code, identifiers, comments, logs, commit messages, and documentation must be written in English.
- **Persian text scope**: Persian text is allowed **only** in i18n dictionaries (`packages/core/src/i18n/fa.ts`) and test fixtures (`fixtures/`). Keep English and Persian i18n keys in parity.
- **Comments explain *why*, never *what***: Keep comments rare and focused on invariants, browser quirks, or non-obvious rationale rather than restating the code.
- **Strict ESM TypeScript**: All packages are strict TypeScript ESM modules. Keep framework dependencies confined to `@raasta/react`.
- **Security hygiene**: Never use `eval`, `new Function`, unsanitized `innerHTML`, or inline event handler attributes.

## Changesets & Releases

Raasta uses [Changesets](https://github.com/changesets/changesets) to manage versioning and changelogs. All publishable `@raasta/*` packages are versioned together in a fixed group, and `@raasta/workbench` is private and ignored.

If your pull request introduces a user-facing change (bug fix, feature, or breaking change) to any publishable package, include a changeset:

```bash
pnpm changeset
```

Follow the prompts to select the affected packages, choose the semver bump level (`patch`, `minor`, or `major`), and write a clear, concise summary in English. Commit the generated markdown file in `.changeset/` alongside your PR.

Internal changes that do not affect published packages (docs, CI, workbench-only changes, test-only changes) do not require a changeset.

## Pull Request Checklist

1. Run `pnpm typecheck`, `pnpm test`, and `pnpm build` locally.
2. Run `pnpm e2e` when changing editor UI, engines, or workbench behavior.
3. Add a changeset (`pnpm changeset`) if your change affects any published `@raasta/*` package.
4. Keep pull requests focused and describe how the change was verified.
