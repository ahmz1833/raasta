# @raasta/export

Experimental browser PDF export for a mounted Raasta editor. This workspace package is private. Existing editor and renderer imports do not depend on it.

Run `pnpm dev` at the repository root, open the [workbench example](http://localhost:5173/?mode=split&fixture=math-heavy&inspector=0&locale=en) and choose **Export PDF**. Try a different fixture or edit the document before opening the dialog.

```ts
import { mountExportButton, mountExportWorkspace, exportPdf } from "@raasta/export";

const source = { editor, preview, filename: "report.pdf" };
const trigger = mountExportButton(toolbar, source);
const direct = mountExportButton(actions, source, { action: "download" });
const panel = mountExportWorkspace(sidebar, source, {
  font: "Estedad",
  latinFont: "Inter",
  size: 13,
  lineSpacing: 1.2,
  justifyParagraphs: true,
  pageNumbers: { format: "fraction", language: "persian", align: "outside", hideFirst: true },
  frame: { kind: "solid", width: 1, margin: 18, color: "#16665b" },
});

const { bytes, pages, warnings } = await exportPdf({ editor });
```

The default trigger opens a dialog. The [one-click example](http://localhost:5173/?export=download&mode=split&fixture=math-heavy&inspector=0&locale=en) uses `action: "download"` for a single **Download PDF** button. It generates and downloads the PDF without opening a dialog or loading the viewer. Both actions accept the same PDF options. The panel is independent and needs a container with a defined height. Call each handle's `destroy()` when unmounting. The lower-level function returns PDF data without opening a dialog or writing files.

Pass a separate Raasta preview when its host has its own styling. Otherwise export uses the split preview, the active visual editor or a hidden preview for source mode. It measures all six heading levels and the margins and padding of common blocks in the host stylesheet. Page margins are independent of the editor's scrolling area.

Omit `lineSpacing` to follow the editor’s current multiplier. Override it from 0.7 to 1.5 for this export. As in the editor, it scales prose line height and the margins between blocks. Heading, code and table line heights follow their own CSS rules. **Use editor spacing** restores inheritance while preserving the rest of the export settings.

**Justify paragraphs** defaults to **On** for export. Set `justifyParagraphs` to `false` for start alignment or `"follow"` to use the editor setting. This leaves the editor unchanged. The last line follows the paragraph direction.

The PDF uses light mode by default, even with a dark editor. Set `mode` to `"dark"` to change the export palette. When the selected mode matches the preview, export uses its colors. The workspace controls always follow the editor theme. Hosts can supply alternate snapshots in `source.palettes` using `capturePreviewStyle`. Page sizes are A4, A5 and US Letter. Font sizes, border widths and margins are in points. The text margin defaults to 48. Set `frame.margin` from 0 to 100 to move the outer edge of the border independently (default 12). Check for overlap with the text or page numbers in the preview.

Page numbers default to enabled, centered, `full` and `auto`. Auto uses Raasta’s document direction detector to choose Persian for RTL prose and English for LTR prose. Without directional prose the editor’s content language supplies the fallback. Set `pageNumbers.enabled` to `false` to hide them. Combine `plain`, `fraction` or `full` with `auto`, `english`, `persian` or `roman`. Full labels use Persian wording with Persian numerals and English wording otherwise. Ordered list markers follow the document language and each item's direction independently.

## Rich content

Fenced code uses the renderer’s existing highlighted spans and reads their styles from the preview CSS for the export theme. Host overrides such as `--rst-syntax-function` apply to selectable PDF text. Unrecognized languages remain plain code. Mermaid diagrams use the editor’s `mermaidStyle` with the light or dark variant selected for the PDF.

Callouts use the renderer’s icons and the preview’s colors. Folded callouts expand so the PDF includes their contents. Nested lists inherit marker shapes at each depth. Footnotes appear once on each page that cites them. The note’s own text determines its direction and whether its marker uses Persian or English digits.

For custom MDX, register a `PdfComponentSpec` with your editor. Its `pdf(props)` method returns a static layout for the sanitized content. Supported kinds are `panel`, `group`, `badge`, `figure` and `video`. The workbench uses them for alerts, tabs, badges, figures and video links. Figure images use the same image resolver as Markdown. Missing images fall back to the caption and source. Document expressions are never executed.

## Browser assets

The build prepares local WebAssembly, PDF.js worker and font resources. Use a bundler that handles ESM dynamic imports and static `new URL(..., import.meta.url)` assets. Serve those resources from your own origin and cache them for offline use. Typst loads on PDF generation. PDF.js loads when opening the workspace. No conversion service or printer is used.

Only the chosen Persian, Latin and code faces are fetched for PDF generation. The build prepares the fonts and licenses locally. Choices include Vazirmatn, Estedad, standard Parastoo, IRANSansX, Inter, Roboto, Open Sans, Source Serif 4, JetBrains Mono, Fira Code and Vazir Code. Unavailable families produce warnings.

Hosts can add Persian faces with `source.fonts`, for example `[{ family: "Peyda", urls: ["/fonts/Peyda_Regular.ttf", "/fonts/Peyda_Bold.ttf"] }]`. Use the internal family name and serve licensed TTF files alongside your app. The workbench also discovers `Peyda*.ttf` and `IRANSansWeb*.ttf` in the ignored `apps/workbench/local-fonts/` folder. Local builds with those files include them in their assets.

## Current limits

The adapter maps Raasta's structured output into paged layout. It cannot reproduce arbitrary host CSS or every MDX component. Text order and half-spaces in extracted mixed-direction text vary by PDF reader. Math uses the renderer’s KaTeX layout and local fonts. Equations and Mermaid diagrams are high-resolution raster graphics with source fallbacks and warnings. Supply `resolveImage(src)` for permitted PNG and JPEG bytes. Inline PNG and JPEG data URLs also work. External document images are never fetched automatically by this adapter.

Run `node scripts/export-probe/browser.mjs` at the repository root to exercise the two components and the PDF API with Chromium and Firefox. The separate engine comparison is documented in [the probe](../../scripts/export-probe/README.md).
