# Languages

Two settings control language, and they are independent:

- **`locale`** is the interface: toolbar, menus and messages. It can be `"en"` or `"fa"`.
- **`contentLanguage`** is the document: spell checking, pasted text and the direction of blocks without letters. It takes any language tag, such as `"en-GB"`, `"fa"`, `"ar"` or `"he"`, and follows `locale` if you don't set it.

```ts
// English interface for a Persian document
createEditor(host, { locale: "en", contentLanguage: "fa" });
```

The direction of a block with letters always comes from its own text. See [Persian and mixed text](/editor/bidi#direction).

## Override directions

`dir` sets the direction of blocks without letters. `uiDir` sets the direction of the toolbar and menus. You rarely need either, because both follow from the languages.

## Change the wording

Replace any interface text with `messages`:

```ts
createEditor(host, {
  messages: {
    placeholder: "Write your article…",
    "mode.wysiwyg": "Editor",
  },
});
```

The keys are in the [English message list](https://github.com/ahmz1833/raasta/blob/main/packages/core/src/i18n/en.ts). To translate the interface into another language, supply all the keys, and set `uiDir` if the language is written right-to-left.
