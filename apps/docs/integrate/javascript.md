# JavaScript

This page covers what an app usually needs beyond [the first editor](/guide/quick-start). Every method is listed in the [API reference](/api/editor).

## React to events

`editor.on` returns a function that removes the listener:

```ts
const stop = editor.on("modeChange", ({ mode, previous }) => {
  console.log(`${previous} → ${mode}`);
});

stop();
```

Warn about unsaved changes:

```ts
window.addEventListener("beforeunload", (event) => {
  if (editor.isDirty()) event.preventDefault();
});
```

## Check a document

`validate` returns the problems in the current source, with their lines:

```ts
const errors = editor.validate().filter((problem) => problem.severity === "error");
if (errors.length === 0) publish(editor.getValue());
```

## Control the editor from your own UI

```ts
boldButton.addEventListener("click", () => {
  editor.exec("bold");
  editor.focus();
});

editor.on("selectionChange", (selection) => {
  boldButton.disabled = !editor.can("bold");
  boldButton.classList.toggle("active", Boolean(selection.active.bold));
});
```

See [Commands](/api/commands) for all of them. `insertMarkdown` and `insertText` add content at the caret.

## Server-side rendering

The editor needs a browser. In a framework that renders on the server, create it in client-only code, such as an effect or mount hook. To show documents from the server, use the [renderer](/integrate/renderer).

## Shadow DOM

Mount into an element inside a shadow root as usual. The styles are added to that shadow root. For a mount point that isn't attached yet, pass the root explicitly:

```ts
createEditor(host, { injectStyles: { root: shadowRoot } });
```
