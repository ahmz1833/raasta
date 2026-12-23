# React

From `@raasta/react`. See the [React guide](/integrate/react) for examples.

## `<RaastaEditor>`

Takes every [editor option](/config/options) as a prop, with these additions and differences:

| Prop                           | Description                                    |
| ------------------------------ | ---------------------------------------------- |
| `value`                        | The text, when you control it                  |
| `defaultValue`                 | The starting text, when you don't              |
| `onChange(value, editor)`      | Called after each edit                         |
| `onModeChange(mode, previous)` | Called when the mode changes                   |
| `className`, `style`           | Apply to the wrapper element                   |
| `editorClassName`              | Class for the `.rst-editor` element inside it  |
| `ref`                          | Receives the [`EditorController`](/api/editor) |

## `useRaastaEditor(options)`

Returns `{ ref, editor }`. Attach `ref` to an element. `editor` is `null` until it is mounted. Changed options are applied on render, except `value`, which is only the starting text.

## `reactComponent(Component, options)`

Returns an [`MdxComponentSpec`](/integrate/components#describe-a-component). `options` takes the same fields, without `render` and `mount`. `name` defaults to the component's `displayName` or function name.
