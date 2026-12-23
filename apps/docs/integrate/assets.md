# Images and uploads

Raasta doesn't store files. Give it an `assets` object that connects to your storage. Every part is optional.

```ts
import { createEditor, type AssetAdapter } from "@raasta/editor";

const assets: AssetAdapter = {
  accept: "image/*",
  maxSize: 5 * 1024 * 1024,
  async upload(file, { signal }) {
    const body = new FormData();
    body.append("file", file);
    const response = await fetch("/api/images", { method: "POST", body, signal });
    if (!response.ok) throw new Error("Upload failed");
    const { url } = await response.json();
    return { url, alt: file.name };
  },
};

createEditor(host, { assets });
```

With `upload`, writers can paste, drop or choose images. Without it, they can still add an image by its address.

| Member                   | Meaning                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| `upload(file, context)`  | Store a file and return its `url`, with optional `alt` and `title`              |
| `openPicker(options)`    | Open your media library. Return the chosen files, or `null` if the user cancels |
| `resolvePreviewUrl(url)` | Turn a stored address into one the browser can show                             |
| `accept`                 | Allowed file types, `"image/*"` by default                                      |
| `maxSize`                | Largest file in bytes. Bigger files are refused before `upload` runs            |

The upload `context` has `kind` (`"image"` or `"file"`), a `signal` that is aborted when the upload is cancelled, and `onProgress(fraction)`, which takes a number from 0 to 1 and updates the progress message.

::: warning
`accept` and `maxSize` are for convenience. Check the type and size again on your server.
:::

## Private or internal addresses

If documents store something other than a public address, `resolvePreviewUrl` translates it for display. The document keeps the original:

```ts
const assets: AssetAdapter = {
  async resolvePreviewUrl(url) {
    if (!url.startsWith("media:")) return url;
    const response = await fetch(`/api/sign?id=${encodeURIComponent(url.slice(6))}`);
    return response.text();
  },
};
```

## Follow uploads

The editor sends `uploadStart`, `uploadProgress` and `uploadEnd` [events](/api/editor#events), for example to disable your Save button during an upload.
