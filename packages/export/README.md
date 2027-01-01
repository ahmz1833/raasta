# @raasta/export

Experimental browser PDF export for a mounted Raasta editor. This workspace package is private. Existing editor and renderer imports do not depend on it.

Run `pnpm dev` at the repository root, open the [workbench example](http://localhost:5173/?mode=split&fixture=math-heavy&inspector=0&locale=en) and choose **Export PDF**. Try a different fixture or edit the document before opening the dialog.

```ts
import { mountExportButton, mountExportWorkspace, exportPdf } from "@raasta/export";

const source = { editor, preview, filename: "report.pdf" };
const trigger = mountExportButton(toolbar, source);
const panel = mountExportWorkspace(sidebar, source, {
  font: "Estedad",
  latinFont: "Inter",
  size: 13,
  lineSpacing: 1.2,
  pageNumbers: { format: "fraction", align: "outside", hideFirst: true },
  frame: { kind: "solid", width: 1, color: "#16665b" },
});

const { bytes, pages, warnings } = await exportPdf({ editor });
```

The trigger opens its own dialog. The panel is independent and needs a container with a defined height. Call each handle's `destroy()` when unmounting. The lower-level function returns PDF data without opening a dialog or writing files.

Pass a separate Raasta preview when its host has its own styling. Otherwise export uses the split preview, the active visual editor or a hidden preview for source mode. It measures all six heading levels and the margins and padding of common blocks in the host stylesheet. Page margins are independent of the editor's scrolling area.

Omit `lineSpacing` to follow the editor’s current multiplier. Override it from 0.7 to 1.5 for this export. As in the editor, it scales prose line height and the margins between blocks. Heading, code and table line heights follow their own CSS rules. **Use editor spacing** restores inheritance while preserving the rest of the export settings.

Default styling follows the preview. Set `mode` to `"light"` or `"dark"` to change the export palette independently. Hosts can supply alternate snapshots in `source.palettes` using `capturePreviewStyle`. Page sizes are A4, A5 and US Letter. Font sizes, border widths and margins are in points.

## Browser assets

The build prepares local WebAssembly, PDF.js worker and font resources. Use a bundler that handles ESM dynamic imports and static `new URL(..., import.meta.url)` assets. Serve those resources from your own origin and cache them for offline use. Typst loads on PDF generation. PDF.js loads when opening the workspace. No conversion service or printer is used.

The font choices use the same Fontsource packages as Notes. Only the chosen Persian, Latin and code faces are fetched for PDF generation. The build decompresses WOFF2 for Typst and includes the font licenses. Supported families are Vazirmatn, Estedad, Parastoo, Inter, Source Serif 4, JetBrains Mono and Fira Code. Unavailable families produce warnings.

## Current limits

The adapter maps Raasta's structured output into paged layout. It cannot reproduce arbitrary host CSS or every MDX component. Text order and half-spaces in extracted mixed-direction text vary by PDF reader. Math uses the renderer’s KaTeX layout and local fonts. Equations and Mermaid diagrams are high-resolution raster graphics with source fallbacks and warnings. Supply `resolveImage(src)` for permitted PNG and JPEG bytes. Inline PNG and JPEG data URLs also work. External document images are never fetched automatically by this adapter.

Run `node scripts/export-probe/browser.mjs` at the repository root to exercise the two components and the PDF API with Chromium and Firefox. The separate engine comparison is documented in [the probe](../../scripts/export-probe/README.md).
