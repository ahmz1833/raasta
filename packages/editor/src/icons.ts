import type { BlockDirection, TextDirection } from "@raasta/core";
import { directionIconPath } from "@raasta/wysiwyg";

const svg = (body: string) =>
  `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export function directionIcon(dir: TextDirection, override: BlockDirection = "auto"): string {
  return svg(`<path d="${directionIconPath(dir, override)}"/>`);
}

/** Built-in 20px stroke icons. Keys are toolbar item ids. */
export const ICONS: Record<string, string> = {
  undo: svg('<path d="M7 5 3.5 8.5 7 12"/><path d="M3.5 8.5H12a4.5 4.5 0 0 1 0 9H9"/>'),
  redo: svg('<path d="M13 5l3.5 3.5L13 12"/><path d="M16.5 8.5H8a4.5 4.5 0 0 0 0 9h3"/>'),
  bold: svg('<path d="M6 4h5a3 3 0 0 1 0 6H6z"/><path d="M6 10h6a3 3 0 0 1 0 6H6z"/>'),
  italic: svg('<path d="M9 4h6M5 16h6M12 4 8 16"/>'),
  strike: svg('<path d="M4 10h12"/><path d="M13.5 6.5C13 5 11.7 4 10 4 8 4 6.5 5.2 6.5 6.8c0 1 .5 1.8 1.6 2.4"/><path d="M7 13.5c.5 1.5 1.6 2.5 3.3 2.5 2 0 3.5-1.2 3.5-2.8 0-.6-.2-1.2-.6-1.6"/>'),
  code: svg('<path d="M7 6 3 10l4 4M13 6l4 4-4 4"/>'),
  link: svg('<path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-.9.9"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l.9-.9"/>'),
  heading: svg('<path d="M5 4v12M13 4v12M5 10h8"/><path d="M16 9l1.5-1v8"/>'),
  paragraph: svg('<path d="M11 4v12M14 4v12"/><path d="M15.5 4H9a3.5 3.5 0 0 0 0 7h2"/>'),
  bulletList: svg('<path d="M8 5h9M8 10h9M8 15h9"/><circle cx="4" cy="5" r=".9" fill="currentColor"/><circle cx="4" cy="10" r=".9" fill="currentColor"/><circle cx="4" cy="15" r=".9" fill="currentColor"/>'),
  orderedList: svg('<path d="M9 5h8M9 10h8M9 15h8"/><path d="M3.5 4 4.5 3.5V7M3.5 7h2"/><path d="M3.3 11.2a1 1 0 0 1 1.9.4c0 .8-1.9 1.4-1.9 2.4h2"/>'),
  taskList: svg('<rect x="3" y="3.5" width="5" height="5" rx="1"/><path d="m4.2 6 1 1 1.8-2"/><rect x="3" y="11.5" width="5" height="5" rx="1"/><path d="M11 6h6M11 14h6"/>'),
  blockquote: svg('<path d="M4 5v10"/><path d="M8 7h8M8 10h8M8 13h5"/>'),
  callout: svg('<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M10 7.5v3M10 13h.01"/>'),
  codeBlock: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="m7.5 8-2 2 2 2M12.5 8l2 2-2 2"/>'),
  mermaid: svg('<rect x="3" y="3" width="6" height="4.5" rx="1"/><rect x="11" y="12.5" width="6" height="4.5" rx="1"/><rect x="3" y="12.5" width="5.5" height="4.5" rx="1"/><path d="M6 7.5v5M6 10h8v2.5"/>'),
  mathBlock: svg('<path d="M15 5H6l4.5 5L6 15h9"/>'),
  inlineMath: svg('<path d="M3 15c2 0 2-1.5 2.5-5S7 5 9 5M3.5 9.5h5"/><path d="m11 9 5 6M16 9l-5 6"/>'),
  table: svg('<rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8h14M3 12h14M8 4v12M12.5 4v12"/>'),
  hr: svg('<path d="M3 10h14"/><path d="M6 6h8M6 14h8" opacity=".4"/>'),
  image: svg('<rect x="3" y="4" width="14" height="12" rx="2"/><circle cx="7.5" cy="8" r="1.3"/><path d="m3.5 14.5 4-4 3 3 2-2 4 3.5"/>'),
  component: svg('<path d="M7 4 3 7.5 7 11M13 4l4 3.5-4 3.5"/><path d="M5 16h10" /><path d="M11 2.5 9 12.5"/>'),
  frontmatter: svg('<path d="M5 3h7l3 3v11H5z"/><path d="M12 3v3h3M8 10h4M8 13h4"/>'),
  insertZwnj: svg('<path d="M10 3v14" stroke-dasharray="2 2"/><path d="M3 7c0 3 1 4 3.5 4M17 7c0 3-1 4-3.5 4"/>'),
  toggleInvisibles: svg('<path d="M10 4v12M14 4v12"/><path d="M15.5 4H9a3.5 3.5 0 0 0 0 7h1"/>'),
  clearFormatting: svg('<path d="M5 4h10M10 4 7.5 16"/><path d="m12 12 4 4M16 12l-4 4"/>'),
  fullscreen: svg('<path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4"/>'),
  exitFullscreen: svg('<path d="M7 3v4H3M13 3v4h4M7 17v-4H3M13 17v-4h4"/>'),
  help: svg('<circle cx="10" cy="10" r="7.5"/><path d="M7.8 7.8a2.3 2.3 0 0 1 4.4.9c0 1.6-2.2 1.9-2.2 3.3M10 14.3h.01"/>'),
  more: svg('<circle cx="4.5" cy="10" r="1" fill="currentColor"/><circle cx="10" cy="10" r="1" fill="currentColor"/><circle cx="15.5" cy="10" r="1" fill="currentColor"/>'),
  sourceOptions: svg('<path d="M3 5.5h2.5M9.5 5.5H17M3 10h8M15 10h2M3 14.5h4M11 14.5h6"/><circle cx="7.5" cy="5.5" r="2"/><circle cx="13" cy="10" r="2"/><circle cx="9" cy="14.5" r="2"/>'),
  chevronDown: svg('<path d="m5 8 5 5 5-5"/>'),
  chevronRight: svg('<path d="m8 5 5 5-5 5"/>'),
  arrowUp: svg('<path d="M10 16V4M5 9l5-5 5 5"/>'),
  arrowDown: svg('<path d="M10 4v12M5 11l5 5 5-5"/>'),
  replaceOne: svg('<rect x="9" y="3" width="8" height="5" rx="1.2"/><rect x="9" y="12" width="8" height="5" rx="1.2" fill="currentColor"/><path d="M6 5.5H3.5v9H6M4.5 12.5l2 2-2 2"/>'),
  replaceAll: svg('<rect x="10" y="2.5" width="7" height="4" rx="1"/><rect x="10" y="8" width="7" height="4" rx="1" fill="currentColor"/><rect x="10" y="13.5" width="7" height="4" rx="1" fill="currentColor"/><path d="M7 4.5H3.5v9H6.5M5 11.5l2 2-2 2"/>'),
  close: svg('<path d="m5 5 10 10M15 5 5 15"/>'),
  pin: svg('<path d="M6 3h8M7 3v5l-3 4v1h12v-1l-3-4V3M10 13v5"/>'),
  outline: svg('<path d="M4 5h12M6 10h10M8 15h8"/>'),
  upload: svg('<path d="M10 13V4M6.5 7.5 10 4l3.5 3.5"/><path d="M4 13v3h12v-3"/>'),
  library: svg('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>'),
  warning: svg('<path d="M10 3 2.5 16.5h15z"/><path d="M10 8v4M10 14.5h.01"/>'),
  check: svg('<path d="m4.5 10.5 3.5 3.5 7.5-8"/>'),
  "mode-wysiwyg": svg('<path d="M3 15.5 12.5 6l2.5 2.5L5.5 18H3z"/><path d="m11 7.5 2.5 2.5"/>'),
  "mode-source": svg('<path d="M7 6 3 10l4 4M13 6l4 4-4 4"/>'),
  "mode-split": svg('<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M10 4v12"/>'),
};

/** Icons whose meaning follows reading direction. */
export const FLIP_IN_RTL = new Set(["undo", "redo", "bulletList", "blockquote", "outline"]);
