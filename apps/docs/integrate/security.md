# Security

Raasta is made for documents you may not trust. Its limits:

- **Documents never run code.** MDX expressions and `import` lines are errors by default. If you allow them, they are kept as text and still never run.
- **HTML is sanitized.** Scripts, event handlers and unsafe addresses such as `javascript:` are removed before anything is shown.
- **Only your components are drawn**, with plain data as properties.
- **Mermaid** runs in its strict mode, and its output is sanitized as well.

## What is still up to you

- **Your components, toolbar items and plugins are trusted.** HTML strings returned by `render` are sanitized, but elements and `mount` are not. Don't put property values into `innerHTML`.
- **The Markdown source is not sanitized.** `getValue()` returns what the user wrote. If another tool renders it, that tool must sanitize it.
- **Check uploads on your server**, including type and size.
- **Extending the sanitizer** with the renderer's `sanitize` option allows more HTML. Add only what you need.

## Stricter settings

For comments from the public, start with the `compact` preset, which turns off HTML and MDX:

```ts
createEditor(host, { preset: "compact", format: "md" });
```

These settings limit the editor, not what someone sends to your server. Apply the same limits when you render:

```ts
renderToHtml(source, { format: "md", rawHtml: false });
```

## Report a problem

Please [report vulnerabilities privately](https://github.com/ahmz1833/raasta/security/advisories/new), not in a public issue.
