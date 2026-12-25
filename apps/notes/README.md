# Raasta Notes

Write, organize and read Markdown in English or Persian. Notes saves your work in the browser or in local files you choose. The server serves static files and never stores or syncs your notes.

## Choose a workspace

- **Browser** stores notes in IndexedDB for the current browser profile and origin. Export important notes before clearing site data or changing the host or port. Deleting a browser note is permanent.
- **Open local folder** in a compatible desktop browser to edit UTF-8 Markdown files in place. Hidden entries and `node_modules` are ignored. Deleted files move to `.raasta-trash` in the workspace. Restore them with your file manager.
- **Open Markdown file** edits a single file in place. **Import** makes a copy. If another tab or program changes a note, export your draft before discarding it.

Use HTTPS or localhost. Let the first online visit finish caching the app before going offline. External links and images may still require a network connection.

## Write and read

Use **+** beside Files to create notes or folders. Drag a note onto a folder to move it. Use tags and search to filter the list. Open Settings to change the language, sidebar direction, theme or fonts.

| Action               | Windows and Linux | macOS        |
| -------------------- | ----------------- | ------------ |
| Find and open a note | Ctrl+P            | Cmd+P        |
| Toggle reading view  | Ctrl+Alt+V        | Cmd+Option+V |

In **Settings → Fonts**, add and reorder fonts separately for normal text and code. The first font that supports each character wins. Select a built-in font while online to keep it available offline. You can also use installed fonts or upload WOFF2, WOFF or TTF files.

## Run with Docker

From the repository root, build and run the app with the workspace libraries.

```sh
docker build -f apps/notes/Dockerfile -t raasta-notes .
docker run --rm -p 127.0.0.1:8080:80 raasta-notes
```

Open <http://localhost:8080>. For remote use, serve the container at the root of a dedicated HTTPS origin. Published images use `ghcr.io/ahmz1833/raasta-notes` with a version tag and `latest`.

## Development

Run these commands from the repository root with the [project prerequisites](../../CONTRIBUTING.md#prerequisites).

```sh
pnpm install --frozen-lockfile
pnpm --filter @raasta/notes dev
```

Run `pnpm test` for the workspace unit suite. For Chromium tests, run the following in a separate terminal.

```sh
pnpm --filter @raasta/notes build
pnpm --filter @raasta/notes exec playwright install chromium
pnpm --filter @raasta/notes e2e
```

Set `CHROMIUM_PATH` to use an installed Chromium executable. Playwright starts a preview on port 4187 unless `NOTES_CONTAINER_URL` points to a running container.

To build without service worker registration, offline caching or update prompts, run `NOTES_PWA=false pnpm --filter @raasta/notes build`. Test this build on a fresh origin so a previously installed service worker cannot serve a cached version.
