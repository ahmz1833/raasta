# Raasta Notes

Notes stay in your browser or selected local workspace.

Local Markdown notes built with Vite, React, TypeScript and the published
`@raasta/react@0.9.1` package. Changes in a sibling Raasta checkout will
not affect this app until the dependency is updated.

## Development

Use Node 24.11+ and the repository’s pinned pnpm version. Run these commands from `apps/notes`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## Offline use and testing

```sh
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm e2e
pnpm preview
```

Set CHROMIUM_PATH to use an installed Chromium executable for e2e instead.
The tests start their own preview server on port 4187. Use the production
build on localhost or HTTPS and allow the first online load to finish caching
before going offline. External resources linked in Markdown may still need a network.

Browser notes live in IndexedDB, scoped to the browser profile and origin (including
port). Dev and preview have separate databases. Export important notes before
changing hosts or clearing site data. Export saves the body as Markdown with
the title used as the filename. Browser note deletion is permanent. If another tab edits
the same note, export the unsaved draft before reloading.

## Docker

CI builds the Docker image and runs Chromium tests against it. To publish,
run **Release Notes Docker image** from the Actions tab on `main`. Once the
full CI suite passes, the workflow pushes the tested image to GitHub Container
Registry with `latest` and `sha-<full-commit-sha>` tags.

```sh
docker run --rm -p 8080:80 ghcr.io/ahmz1833/raasta-notes:latest
```

To build locally from `apps/notes`:

```sh
docker build -t raasta-notes .
docker run --rm -p 8080:80 raasta-notes
```

Open http://localhost:8080 or put the container behind an HTTPS reverse proxy
at the root of a dedicated origin. Nginx serves static assets only. There is
no account, sync service, or server-side storage in this version.

## Organizing and reading

Use + beside Files to create a note or folder. Right-click a row or open
its … menu to see the available actions, including Move to…. On desktop,
drag a note or folder onto a folder to move it. Hold over a collapsed folder
to expand it. Drop on the Files heading or empty tree space to move to root.
In browser workspaces, deleting a folder promotes its notes and subfolders one level. If a promoted
folder name is taken, a numeric suffix keeps the folders separate.

Press Ctrl+K or Cmd+K to find and open another note. The sidebar slides on
desktop and opens as a drawer on mobile. Motion respects the system reduced
motion preference.

Choose a folder or note to set the destination for New note and Import
Markdown. Files clears the selection and filters. The folder selector below
the title moves the open note. Type a tag and press Enter to add it. Search
and tag filters show matching notes with their folder paths.

Read and Edit toggle the rendered document with Ctrl+E or Cmd+E where the
browser allows it. The editor stays mounted so switching back preserves undo.

## Workspaces

Open the workspace switcher at the bottom of the sidebar. Browser opens the
original IndexedDB database. Each new browser workspace has a separate local
database. Open different workspaces in separate tabs to work side by side.
Startup opens Browser. Pick a remembered local workspace to reconnect.

On a compatible desktop browser (Chrome or Edge over HTTPS or localhost),
choose **Open local folder** or **Open Markdown file**. Grant read/write
permission when prompted. These operations edit the originals. Import Markdown
still creates a copy. Browser storage holds the access handles, not a second
database of local notes. Forget access removes the bookmark without touching
the file. The browser may request permission again.

- The folder explorer scans UTF-8 .md and .markdown files recursively, skipping
  dot-prefixed entries and node_modules. It reads the contents into memory for
  search and tag filtering. Select a notes directory rather than a whole drive.
- Filenames supply titles. Use Rename to change a filename. Open the containing
  directory for rename, move, create and delete operations. Moves and renames
  verify the new copy before removing the source. These operations are not
  atomic and an interruption may leave both copies.
- Local deletion moves a note to .raasta-trash at the workspace root. Restore
  it with the file manager. Only empty directories can be deleted. Move or
  rename directories externally and use Refresh from disk.
- Local tags use the YAML tags property. The tag controls edit that property
  in the Markdown source. Browser tags remain separate from Markdown exports.
- The active file is checked on focus and every five seconds while visible.
  Refresh from disk rescans the tree. Before saving, the app checks the original
  content. External editors do not share the app's locks. Avoid simultaneous
  saves. On conflict, export your draft before reloading the disk version.

### Storage and future sync

The editor delegates revision-checked saves to the active Store. Browser and
filesystem adapters implement the same contract in src/storage/store.ts.
A future sync service can bind to the workspace bookmark ID and observe
snapshots independently of the editor. It will need durable remote document
IDs, a change journal and deletion tracking. Local relative paths and session
revisions are not remote identities. No files are sent to a sync server.

## Appearance

Open the gear in the sidebar. Automatic layout places the sidebar on the
right for Persian and on the left for English. Override this independently
with Layout direction. The editor still detects direction per paragraph.

Choose light, dark or system appearance. Each mode remembers its palette.
Under Custom choose New to copy the current palette, name it, adjust colors
and save. Fonts can use installed family names or local WOFF2, WOFF or TTF
files up to 20 MB each. English and Persian selections apply independently
to mixed text. Preferences and font files stay in this browser profile.

## UI conventions

Shared shadcn/ui components live in `src/components/ui`. Use the
`@/` alias for imports from `src`. Prefer the shared controls for common
actions and fields. For example, a compact toolbar action can use

```tsx
import { Button } from '@/components/ui/button'

<Button variant="ghost" size="sm" onClick={openSettings}>
  {t('Settings')}
</Button>
```

Tailwind utilities should refer to semantic colors so that the same controls
work across saved user themes. The values come from the active palette in
`Themes.tsx` and are mapped in `src/index.css`.

| Utility | Palette variable | Intended use |
| --- | --- | --- |
| `bg-background` | `--canvas` | Writing surface |
| `bg-sidebar` | `--sidebar-bg` | Explorer |
| `text-foreground` | `--ink` | Primary text |
| `text-muted-foreground` | `--ink-muted` | Metadata and secondary actions |
| `bg-primary` | `--green` | Active palette accent |
| `border-border` | `--line` | Dividers |

Use logical spacing for layout direction, keep document direction independent
of the shell, and leave typography inside Raasta under the editor's control.
Before updating a shared component, run the production build and browser
tests. The layout tests check alignment, keyboard focus, RTL and Markdown
rendering in both writing and reading views.
