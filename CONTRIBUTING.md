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
| `pnpm release:test` | Test the release and CI scripts                                       |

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

## Writing tests

A test should fail when behavior breaks, and only then. A new default, an extra attribute or a refactoring should not change unrelated tests.

- **Test what a user or a host app can observe**: the document, the rendered page, focus, events and saved data. Avoid private state, exact delays and lists of internal calls. For example, check that a burst of edits is saved once, not that it is saved after 500 ms.
- **State a default once**, in `packages/core/test/defaults.test.ts`, including what each preset changes. Other tests set the options they depend on: use `testOptions()` from `packages/core/test/options.ts` in unit tests and `openWorkbench()` in browser tests. Both spell out the common options of the `cms` preset. With another preset, set what the test relies on yourself.
- **Test a rule where it lives.** `packages/core` owns the direction rules, for example, so other tests use text that is clearly Persian or clearly English.
- **Query the parsed page instead of matching HTML strings.** Only the snapshots in `packages/renderer` compare whole markup.
- **Use real parts**: real React, real DOM events and the real engines. Fake only what a test can't run, such as a disk that fails.
- **Prefer a unit test.** Use a browser test for layout, real input, focus, scrolling and browser differences.
- **Wait for a condition, not for a time.** CI warns about tests that pass only on a retry. Treat them as bugs.

When you fix a bug, check that the new test fails without the fix.

## Pull requests and releases

Use a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) title. Pull requests are squash merged, and a `feat` or `fix` title becomes a changelog line, so describe the behavior a user sees. Use `fix(source): keep the gutter on the selected side` for a fix or `feat(editor): support preview navigation` for a feature. Mark incompatible changes with `!` before the colon and document how to migrate. When one line is not enough, [write the changelog text in the description](./docs/RELEASING.md#changelog-text).

The library, the VS Code extension and Raasta Notes have their own versions and changelogs. A pull request counts for each part whose folder it changes. Maintainers [release a part](./docs/RELEASING.md) by merging its release pull request. Leave versions, tags and changelog files to it.

## Pull request checklist

1. Add regression coverage and run `pnpm typecheck`, `pnpm test` and `pnpm build`.
2. Run `pnpm e2e` for UI or editing changes and `pnpm --filter @raasta/site e2e` for site changes.
3. Check that the PR title gives the right changelog line.
4. Keep the pull request focused and describe how you verified it.
