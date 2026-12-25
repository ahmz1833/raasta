# Raasta Notes

Use Raasta Notes to write Markdown in English and Persian. The app saves notes in your browser or in files you choose. Your notes stay on your device.

## Start Notes

If you already have a Notes address, open it over HTTPS. To run your own copy with Docker, run these commands from the root of the [Raasta repository](https://github.com/ahmz1833/raasta).

```sh
docker build -f apps/notes/Dockerfile -t raasta-notes .
docker run --rm -p 127.0.0.1:8080:80 raasta-notes
```

Open `http://localhost:8080`. On another device, use an HTTPS address. Plain HTTP on a LAN address lacks the browser features Notes needs.

## Choose where to save

- **Browser** keeps notes in this browser profile at this address. Switching browsers, hosts or ports gives you a different workspace. Export important notes before clearing site data.
- **Open local folder** lets a supported desktop browser edit your Markdown files directly. Choose a folder you trust and grant access. Check the list of skipped files if a note is missing. Convert non-UTF-8 files to UTF-8 before refreshing.
- **Open Markdown file** edits one original file. **Import** creates a copy instead.

Browser notes are permanently deleted when you confirm deletion. Notes moves deleted local files into `.raasta-trash` in the workspace folder.

## Write and navigate

Choose **New note** and type a title. In a local folder, press Enter or leave the title field to rename the file. Escape cancels the rename. To rename an individually opened file, first open its containing folder.

Press Ctrl+P (Cmd+P on macOS) to switch notes. Press Ctrl+Alt+V (Cmd+Option+V) to toggle reading view. A link like `[Plan](plan.md)` opens the matching note in the same folder. Web links open separately.

If a second tab or another editor changes a note while you have unsaved edits, export your draft before reloading. Reloading discards the draft.

## Work offline

With the default web build, let the first online visit finish before disconnecting. In **Settings → Fonts**, select built-in fonts while online. Arrange the normal and monospace lists independently. The browser tries each font in order for each character. External images may still require a connection.
