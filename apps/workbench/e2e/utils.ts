import { expect, type Locator, type Page } from "@playwright/test";
import type { EditorMode, EditorPresetName } from "@raasta/core";
import { testOptions } from "../../../packages/core/test/options";
import type { WorkbenchHooks } from "../src/hooks";

/* Browser-side globals for `page.evaluate` callbacks. */
declare global {
  interface Window {
    __raasta: WorkbenchHooks;
    __xss?: unknown;
  }
}

export const ZWNJ = "‌";

export const SEL = {
  root: ".rst-editor",
  toolbar: ".rst-toolbar[role=toolbar]",
  toolbarMore: "button.rst-toolbar-more",
  overflowMenu: ".rst-menu[data-menu=overflow]",
  wysiwyg: ".rst-wysiwyg .ProseMirror[contenteditable]",
  source: ".rst-source .cm-editor .cm-content",
  sourceLine: ".rst-source .cm-editor .cm-line",
  split: ".rst-split",
  preview: ".rst-preview .rst-content",
  statusbar: ".rst-statusbar",
  slashMenu: ".rst-slash-menu[role=listbox]",
  bubbleMenu: ".rst-bubble-menu",
  modeBlocked: '.rst-notice[data-kind="mode-blocked"]',
  invisible: (char: string) => `.rst-invisible[data-char="${char}"]`,
  island: (kind: "code" | "math" | "raw" | "frontmatter") => `.rst-island[data-island="${kind}"]`,
  tableControls: ".rst-table-controls",
  modeButton: (mode: EditorMode) => `.rst-mode-switch button[data-mode="${mode}"]`,
} as const;

export interface OpenOptions {
  preset?: EditorPresetName;
  mode?: EditorMode;
  fixture?: string;
  width?: number | "100%";
  locale?: "fa" | "en";
  theme?: "light" | "dark" | "auto";
  /** Default true: hide workbench chrome so only the editor frame is on screen. */
  minimal?: boolean;
  /** Extra raw URL params (e.g. `{"f.showInvisibles": "1"}`). */
  params?: Record<string, string>;
}

/** Open the workbench with the options of `testOptions()` and wait for `window.__raasta.ready`. Fails with the editor's boot error if it never mounts. */
export async function openWorkbench(page: Page, opts: OpenOptions = {}): Promise<void> {
  const p = new URLSearchParams();
  if (opts.minimal !== false) p.set("chrome", "minimal");
  const { locale, preset, mode, features, chrome, layout } = testOptions({
    locale: opts.locale,
    preset: opts.preset,
    mode: opts.mode,
  });
  const { fixture, width, theme } = opts;
  for (const [k, v] of Object.entries({ preset, mode, fixture, width, locale, theme })) {
    if (v !== undefined) p.set(k, String(v));
  }
  for (const [prefix, group] of Object.entries({ f: features, c: chrome, l: layout })) {
    for (const [k, v] of Object.entries(group ?? {})) p.set(`${prefix}.${k}`, String(v));
  }
  // Default to an empty document so tests start from a known state.
  if (opts.fixture === undefined) p.set("fixture", "__empty__");
  for (const [k, v] of Object.entries(opts.params ?? {})) p.set(k, v);
  // `RAASTA_E2E_IMPL=stub` runs the suite against the textarea stub to self-test the harness.
  if (process.env.RAASTA_E2E_IMPL) p.set("impl", process.env.RAASTA_E2E_IMPL);
  await page.goto(`/?${p}`);
  await page.waitForFunction(() => "__raasta" in window);
  await page.evaluate(() => window.__raasta.ready);
  await expect(page.locator(SEL.root)).toBeVisible();
}

/**
 * Type one character as a key press. Playwright sends characters outside the US layout as an
 * IME composition in Firefox, which smart pairs ignore; a real keyboard layout sends plain input.
 */
export async function pressChar(page: Page, char: string): Promise<void> {
  if (char.charCodeAt(0) < 128) return page.keyboard.type(char);
  await page.evaluate((key) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    if (document.activeElement!.dispatchEvent(event)) document.execCommand("insertText", false, key);
  }, char);
}

export async function getValue(page: Page): Promise<string> {
  return page.evaluate(() => window.__raasta.editor.getValue());
}

export async function getMode(page: Page): Promise<EditorMode> {
  return page.evaluate(() => window.__raasta.editor.getMode());
}

/** Replace the document (and the inspector baseline) with `text`. */
export async function loadText(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => window.__raasta.loadSource(t), text);
}

export async function setFixture(page: Page, id: string): Promise<string> {
  return page.evaluate((fid) => {
    window.__raasta.setFixture(fid);
    return window.__raasta.fixtures[fid]!;
  }, id);
}

export async function setMode(page: Page, mode: EditorMode, force = false) {
  return page.evaluate(([m, f]) => window.__raasta.editor.setMode(m as EditorMode, { force: f as boolean }), [mode, force] as const);
}

export function surface(page: Page, mode: "wysiwyg" | "source"): Locator {
  return page.locator(mode === "wysiwyg" ? SEL.wysiwyg : SEL.source).first();
}

/** Focus the editing surface and put the caret at the very end of the document. */
export async function focusEnd(page: Page, mode: "wysiwyg" | "source"): Promise<void> {
  const s = surface(page, mode);
  await expect(s).toBeVisible();
  await s.click();
  await page.keyboard.press("ControlOrMeta+End");
}

/** Wait until `getValue()` satisfies `predicate`, returning the value. */
export async function expectValue(page: Page, predicate: (v: string) => boolean, message?: string): Promise<string> {
  let last = "";
  await expect
    .poll(
      async () => {
        last = await getValue(page);
        return predicate(last);
      },
      { message: message ?? "editor value predicate" },
    )
    .toBe(true);
  return last;
}

/**
 * Logical caret position inside the block that contains the DOM selection:
 * `offset` counts UTF-16 units of the block's text before the caret. Works for
 * ProseMirror blocks and CodeMirror lines alike, so tests stay engine-agnostic.
 */
export async function caret(page: Page): Promise<{ text: string; offset: number; tag: string }> {
  return page.evaluate(() => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return { text: "", offset: -1, tag: "" };
    const focus = sel.focusNode!;
    const start = focus.nodeType === Node.ELEMENT_NODE ? (focus as Element) : focus.parentElement!;
    const block = start.closest(".cm-line, p, h1, h2, h3, h4, h5, h6, li, td, th, pre") as HTMLElement | null;
    if (!block) return { text: "", offset: -1, tag: start.tagName };
    const r = document.createRange();
    r.setStart(block, 0);
    r.setEnd(sel.focusNode!, sel.focusOffset);
    return { text: block.textContent ?? "", offset: r.toString().length, tag: block.tagName };
  });
}

/** Scrollable ancestors (and the window) with their scroll offsets. */
export async function scrollSnapshot(page: Page, selector: string): Promise<number[]> {
  return page.evaluate((sel) => {
    const out: number[] = [window.scrollX, window.scrollY];
    let el = document.querySelector(sel) as HTMLElement | null;
    while (el) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) out.push(el.scrollTop, el.scrollLeft);
      el = el.parentElement;
    }
    return out;
  }, selector);
}

/** Make the window itself scrollable and scroll it a bit, so stray page scrolling is observable. */
export async function makeWindowScrollable(page: Page): Promise<void> {
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "3000px";
    spacer.setAttribute("data-test", "spacer");
    document.body.append(spacer);
    window.scrollTo(0, 40);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

/** Dispatch a synthetic paste with the given clipboard payload on `selector` (default: focused element). */
export async function paste(page: Page, data: { text?: string; html?: string; files?: Array<{ name: string; type: string; base64: string }> }, selector?: string) {
  await page.evaluate(
    ({ data, selector }) => {
      const dt = new DataTransfer();
      if (data.text !== undefined) dt.setData("text/plain", data.text);
      if (data.html !== undefined) dt.setData("text/html", data.html);
      for (const f of data.files ?? []) {
        const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], f.name, { type: f.type }));
      }
      const target = (selector ? document.querySelector(selector) : document.activeElement) ?? document.body;
      const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true });
      // Firefox ignores `clipboardData` in the constructor; shadowing the getter works in every engine.
      Object.defineProperty(ev, "clipboardData", { value: dt });
      target.dispatchEvent(ev);
    },
    { data, selector },
  );
}

/** Dispatch dragenter/dragover/drop carrying files onto the element matching `selector`. */
export async function dropFiles(page: Page, selector: string, files: Array<{ name: string; type: string; base64: string }>) {
  await page.evaluate(
    ({ selector, files }) => {
      const target = document.querySelector(selector)!;
      const rect = target.getBoundingClientRect();
      const dt = new DataTransfer();
      for (const f of files) {
        const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], f.name, { type: f.type }));
      }
      const init = { dataTransfer: dt, bubbles: true, cancelable: true, composed: true, clientX: rect.left + 20, clientY: rect.top + 20 };
      target.dispatchEvent(new DragEvent("dragenter", init));
      target.dispatchEvent(new DragEvent("dragover", init));
      target.dispatchEvent(new DragEvent("drop", init));
    },
    { selector, files },
  );
}

/** 1×1 transparent PNG. */
export const TINY_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

export async function loggedEvents(page: Page, name: string) {
  return page.evaluate((n) => window.__raasta.events.filter((e) => e.name === n).map((e) => e.payload), name);
}

/** Collect console errors and page errors for the lifetime of the test. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

/** Concatenated text-node values of the parsed document (escapes resolved), for order-sensitive checks. */
export async function modelText(page: Page, source: string): Promise<string> {
  return page.evaluate((src) => {
    const out: string[] = [];
    const visit = (n: { type: string; value?: string; children?: unknown[] }) => {
      if ((n.type === "text" || n.type === "inlineCode") && n.value) out.push(n.value);
      for (const c of (n.children ?? []) as Array<typeof n>) visit(c);
    };
    const tree = window.__raasta.parse(src).tree;
    if (tree) visit(tree as never);
    return out.join("");
  }, source);
}

/** Ids of fixtures with no expected errors, read from the page (single source of truth). */
export async function validFixtureIds(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__raasta.fixtureList.filter((f) => !f.expectsErrors).map((f) => f.id));
}
