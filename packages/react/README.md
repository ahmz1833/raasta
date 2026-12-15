# @raasta/react

React bindings for the Raasta Markdown and MDX editor. Use React and React DOM 18 or later. This package includes the editor as a dependency.

## Install

Review the [KaTeX override](https://github.com/ahmz1833/raasta/blob/main/docs/INSTALL.md#configure-katex) before changing any existing application overrides.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/react
```

## Usage

Mount the editor in a client component. Use `defaultValue` for an uncontrolled editor or `value` with `onChange` for a controlled draft.

```tsx
"use client";

import { useState } from "react";
import { RaastaEditor } from "@raasta/react";

export function ArticleEditor() {
  const [text, setText] = useState("# New article");
  return <RaastaEditor mode="split" value={text} onChange={setText} />;
}
```

Use `useRaastaEditor` for an imperative mount or `reactComponent` to register a trusted component.

[Integration guide](https://github.com/ahmz1833/raasta/blob/main/docs/INTEGRATION.md) · [Try Raasta](https://ahmz1833.github.io/raasta/lab/) · [GPL-3.0-only](https://github.com/ahmz1833/raasta/blob/main/LICENSE)
