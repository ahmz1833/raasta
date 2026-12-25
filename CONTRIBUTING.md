# Contributing to Raasta

Thank you for your interest in contributing to Raasta!

## Prerequisites

- **Node.js** 22.18+, 24.11+, or 26+ (CI tests the latest Node 22 and Node 24)
- **pnpm** `12` (see the `packageManager` field in `package.json`; Corepack or a local pnpm 12 binary is recommended)

## Setup

```bash
git clone https://github.com/ahmz1833/raasta.git
cd raasta
pnpm install --frozen-lockfile
```

Packages export their TypeScript sources (`src/*.ts`) directly during development, so no upfront build step is required to run unit tests or the workbench.

## Common Scripts

| Script              | Description                                                           |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm dev`          | Start the `@raasta/workbench` development server                      |
| `pnpm typecheck`    | Run TypeScript project references check (`tsc -b`)                    |
| `pnpm test`         | Run all Vitest unit test projects once                                |
| `pnpm test:watch`   | Run Vitest in watch mode                                              |
| `pnpm build`        | Bundle JavaScript with `tsup` and emit declarations with TypeScript 7 |
| `pnpm e2e`          | Run Playwright E2E tests against the workbench (Chromium and Firefox) |
| `pnpm e2e:ui`       | Open the Playwright interactive UI                                    |
| `pnpm lint`         | Check formatting with Prettier                                        |
| `pnpm format`       | Format files with Prettier                                            |
| `pnpm release:plan` | Preview the next version and release notes                            |
| `pnpm release:test` | Test versioning, package verification and npm retry behavior                |

To run unit tests for a single package:

```bash
pnpm exec vitest run --project <core|renderer|source|wysiwyg|editor|react>
```

[Raasta Notes](./apps/notes/README.md) lives in `apps/notes`. Start it with `pnpm --filter @raasta/notes dev`. Run its unit tests with `pnpm exec vitest run --project notes`. For browser tests, build it with `pnpm --filter @raasta/notes build`, then run `pnpm --filter @raasta/notes e2e`. Use `feat(notes): ...` or `fix(notes): ...` for Notes commits.

The VS Code extension lives in `apps/vscode`. Test it with `pnpm --filter ./apps/vscode test` and `pnpm --filter ./apps/vscode e2e`, and build a `.vsix` with `bash scripts/bundle-vscode.sh`.

## Architecture & Engineering Contracts

Before making changes to packages, read [`docs/CONTRACTS.md`](./docs/CONTRACTS.md). It documents the package boundaries, styling conventions (`rst-` class prefix, `@layer raasta`), DOM contract selectors, and the engine runtime contract.

## Code Rules

- **English-only code and comments**: All code, identifiers, comments, logs, commit messages, and documentation must be written in English.
- **Persian text scope**: Persian text is allowed **only** in i18n dictionaries (such as `packages/core/src/i18n/fa.ts` and `apps/notes/src/i18n/fa.ts`), test fixtures (`fixtures/`) and the Persian documentation (`apps/docs/fa/`). Keep English and Persian i18n keys in parity.
- **Documentation in both languages**: When you change a page in `apps/docs`, change its Persian version in `apps/docs/fa` too. The tests compare their sections, code samples and links.
- **Comments explain _why_, never _what_**: Keep comments rare and focused on invariants, browser quirks, or non-obvious rationale rather than restating the code.
- **Strict ESM TypeScript**: All packages are strict TypeScript ESM modules. Keep framework dependencies confined to `@raasta/react`.
- **Security hygiene**: Never use `eval`, `new Function`, unsanitized `innerHTML`, or inline event handler attributes.

## Pull requests and releases

Use a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) title. Describe user-visible behavior clearly because the release workflow uses these titles in the changelog. Use `fix(source): keep the gutter on the selected side` for a fix or `feat(editor): support preview navigation` for a feature. Mark incompatible changes with `!` before the colon or a `BREAKING CHANGE:` footer and document how to migrate.

The [release workflow](./docs/RELEASING.md) versions all six public packages together and publishes the verified archives to GitHub and npm. Contributors can build and test without registry credentials. The VS Code extension has [its own version and release](./docs/RELEASING.md#vs-code-extension). Notes has its own version and [changelog](./apps/notes/CHANGELOG.md) and ships as a Docker image. Leave package versions and tags to the workflow. Optional highlights belong under `## Unreleased` in [CHANGELOG.md](./CHANGELOG.md).

## Pull request checklist

1. Add regression coverage and run `pnpm typecheck`, `pnpm test` and `pnpm build`.
2. Run `pnpm e2e` for UI or editing changes and `pnpm --filter @raasta/site e2e` for site changes.
3. Check the PR title and squash subject for the correct release intent.
4. Keep the pull request focused and describe how you verified it.
