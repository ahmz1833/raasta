# Toolbar and menus

## Choose the toolbar items

Pass a list to `chrome.toolbar`. `"|"` adds a separator.

```ts
createEditor(host, {
  chrome: { toolbar: ["bold", "italic", "link", "|", "bulletList", "image", "|", "mode", "fullscreen"] },
});
```

Items are [command names](/api/commands), plus `mode` for the mode buttons, `fullscreen`, and `help` for the shortcut list. Items for a feature you turned off are hidden.

The built-in lists are exported as `TOOLBAR_FULL` and `TOOLBAR_COMPACT`, so you can add to them:

```ts
import { createEditor, TOOLBAR_FULL } from "@raasta/editor";

createEditor(host, { chrome: { toolbar: [...TOOLBAR_FULL, "help"] } });
```

`toolbar: "floating"` removes the bar and shows the formatting menu over selected text only.

## Add your own button

Describe the button in `extensions.toolbarItems`, then put its `id` in the toolbar:

```ts
createEditor(host, {
  chrome: { toolbar: ["bold", "italic", "|", "signature"] },
  extensions: {
    toolbarItems: [
      {
        id: "signature",
        label: { en: "Insert signature", fa: "Signature" },
        run(editor) {
          editor.insertMarkdown("\n\n*The editors*");
        },
      },
    ],
  },
});
```

| Field               | Meaning                                        |
| ------------------- | ---------------------------------------------- |
| `id`                | The name used in the toolbar list              |
| `label`             | Text, or one text per interface language       |
| `icon`              | Inline SVG                                     |
| `shortcut`          | Shown in the tooltip. It does not bind the key |
| `run(editor)`       | Called on click                                |
| `isActive(editor)`  | Return `true` to show the button as pressed    |
| `isEnabled(editor)` | Return `false` to disable it                   |

## Add to the slash menu

Each entry inserts Markdown, runs a built-in command, or calls your function:

```ts
createEditor(host, {
  extensions: {
    slashCommands: [
      {
        id: "meeting",
        label: "Meeting notes",
        keywords: ["agenda", "minutes"],
        markdown: "## Meeting\n\n- [ ] Agenda\n- [ ] Decisions",
      },
      { id: "warning", label: "Warning box", command: "callout", args: { kind: "warning" } },
      { id: "today", label: "Today's date", run: (editor) => editor.insertText(new Date().toDateString()) },
    ],
  },
});
```

`group` places the entry under a heading: `basic`, `lists`, `media`, `advanced` (the default), `components`, or a name of your own. `icon` takes inline SVG.

## Add editor plugins

`extensions.source` accepts [CodeMirror 6 extensions](https://codemirror.net/docs/) for source mode, and `extensions.wysiwyg` accepts [ProseMirror plugins](https://prosemirror.net/docs/) for visual mode. Your app must use the same copies of the CodeMirror and ProseMirror packages as Raasta. Two copies in one bundle will not work together.
