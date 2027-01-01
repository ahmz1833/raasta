import type { Root } from "mdast";

/* ------------------------------------------------------------------ */
/* Primitive enums                                                      */
/* ------------------------------------------------------------------ */

export type EditorMode = "wysiwyg" | "source" | "split";
export type EditorPresetName = "cms" | "obsidian" | "typora" | "compact" | "source-only";
export type ToolbarVariant = "full" | "compact" | "floating" | "none";
export type ToolbarOverflow = "menu" | "wrap" | "scroll";
export type TextDirection = "rtl" | "ltr";
export type BlockDirection = TextDirection | "auto";
export type Locale = "fa" | "en";
export const MERMAID_STYLES = ["default", "classic", "neo", "redux", "redux-color"] as const;
export type MermaidStyle = (typeof MERMAID_STYLES)[number];
export type ThemeName = "light" | "dark" | "auto";
/** Document syntax: MDX (JSX, expressions, ESM) or plain CommonMark + GFM Markdown. */
export type DocumentFormat = "mdx" | "md";

/* ------------------------------------------------------------------ */
/* Commands                                                             */
/* ------------------------------------------------------------------ */

/**
 * Engine-agnostic command identifiers. Both engines implement the subset
 * that makes sense for them; `can()` reports availability.
 */
export type CommandId =
  | "undo"
  | "redo"
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "link"
  | "paragraph"
  | "heading"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "blockquote"
  | "callout"
  | "codeBlock"
  | "mathBlock"
  | "inlineMath"
  | "table"
  | "hr"
  | "image"
  | "component"
  | "frontmatter"
  | "insertZwnj"
  | "toggleDir"
  | "toggleInvisibles"
  | "toggleLineNumbers"
  | "toggleActiveLine"
  | "toggleWordWrap"
  | "toggleMonospace"
  | "mermaid"
  | "addRowBefore"
  | "addRowAfter"
  | "deleteRow"
  | "addColumnBefore"
  | "addColumnAfter"
  | "deleteColumn"
  | "deleteTable"
  | "alignColumn"
  | "clearFormatting";

export interface CommandArgs {
  heading?: { level: 1 | 2 | 3 | 4 | 5 | 6 };
  link?: { href?: string; title?: string };
  codeBlock?: { lang?: string };
  callout?: { kind?: string };
  table?: { rows?: number; cols?: number };
  image?: { src?: string; alt?: string; title?: string };
  component?: { name: string; props?: Record<string, PropValue> };
  toggleDir?: { dir?: BlockDirection };
  alignColumn?: { align: "left" | "center" | "right" | null };
}

export type CommandArg<C extends CommandId> = C extends keyof CommandArgs ? CommandArgs[C] : undefined;

/* ------------------------------------------------------------------ */
/* Diagnostics                                                          */
/* ------------------------------------------------------------------ */

export type DiagnosticCode =
  | "mdx-syntax"
  | "esm-disallowed"
  | "expression-disallowed"
  | "unknown-component"
  | "invalid-prop"
  | "missing-prop"
  | "raw-html-disallowed"
  | "jsx-disallowed"
  | "unsafe-url"
  | "frontmatter-syntax";

export interface Diagnostic {
  /** 0-based UTF-16 offsets into the source string. */
  from: number;
  to: number;
  /** 1-based line / column, for human display. */
  line: number;
  column: number;
  severity: "error" | "warning" | "info";
  code: DiagnosticCode;
  message: string;
  /** Interpolation values for the `diag.<code>` i18n message (e.g. `name`, `prop`, `detail`). */
  params?: Record<string, string | number>;
}

/* ------------------------------------------------------------------ */
/* Assets                                                               */
/* ------------------------------------------------------------------ */

export interface AssetRef {
  url: string;
  alt?: string;
  title?: string;
  name?: string;
  mime?: string;
  width?: number;
  height?: number;
}

export type AssetKind = "image" | "file";

export interface UploadContext {
  kind: AssetKind;
  /** 0..1 */
  onProgress(fraction: number): void;
  signal: AbortSignal;
}

export interface PickerOptions {
  kind: AssetKind;
  multiple: boolean;
  accept?: string;
}

/** Host-provided storage bridge. Every member is optional so read-only or link-only setups work. */
export interface AssetAdapter {
  upload?(file: File, ctx: UploadContext): Promise<AssetRef>;
  openPicker?(opts: PickerOptions): Promise<AssetRef[] | null>;
  /** Map a stored URL (e.g. `s3://` or a CMS id) to something the browser can display. */
  resolvePreviewUrl?(url: string): string | Promise<string>;
  /** MIME accept string for drop / paste / file input. Defaults to `image/*`. */
  accept?: string;
  /** Max upload size in bytes; larger files are rejected before `upload` is called. */
  maxSize?: number;
}

/* ------------------------------------------------------------------ */
/* History                                                              */
/* ------------------------------------------------------------------ */

/** Undo stack owned by the host, e.g. an IDE whose document model already records every edit. */
export interface HistoryAdapter {
  undo(): void;
  redo(): void;
  /** Enable the toolbar buttons. Both default to always enabled. */
  canUndo?(): boolean;
  canRedo?(): boolean;
}

/* ------------------------------------------------------------------ */
/* MDX components                                                       */
/* ------------------------------------------------------------------ */

/** Only JSON-safe literals; attribute expressions are evaluated as literals, never executed. */
export type PropValue = string | number | boolean | null | PropValue[] | { [key: string]: PropValue };

export interface PropSpec {
  type: "string" | "number" | "boolean" | "enum" | "url" | "json";
  label?: string | Partial<Record<Locale, string>>;
  description?: string | Partial<Record<Locale, string>>;
  required?: boolean;
  default?: PropValue;
  /** For `enum`. */
  options?: string[];
  /** Direction of the input used to edit a string prop (Persian titles vs. LTR ids). */
  dir?: BlockDirection;
  multiline?: boolean;
}

export interface ComponentRenderContext {
  props: Record<string, PropValue>;
  /** Rendered children (renderer) or null when the editor injects an editable slot instead. */
  children: DocumentFragment | null;
  dir: TextDirection;
  locale: Locale;
  /** `editor` = live preview inside an editing surface; `render` = final output. */
  target: "editor" | "render";
}

export interface ComponentMountHandle {
  update?(ctx: ComponentRenderContext): void;
  destroy?(): void;
}

export interface MdxComponentSpec {
  /** JSX tag name, e.g. `Callout` or `Video`. */
  name: string;
  /** `flow` = block-level element, `text` = inline element. */
  kind: "flow" | "text";
  hasChildren: boolean;
  props?: Record<string, PropSpec>;
  label?: string | Partial<Record<Locale, string>>;
  description?: string | Partial<Record<Locale, string>>;
  /** Inline SVG markup for menus. Sanitized before insertion. */
  icon?: string;
  /** Markdown inserted as children when the component is created from a menu. */
  defaultChildren?: string;
  /** Hide from slash menu / component picker while still allowing it in content. */
  hidden?: boolean;
  /**
   * Synchronous preview. Return an element or an HTML string (sanitized).
   * For components with children, include an element with `data-rst-slot="children"`
   * where children (or the editable content in WYSIWYG) are placed.
   */
  render?(ctx: ComponentRenderContext): HTMLElement | string | null;
  /** Framework integration (React/Vue portals). Preferred over `render` when present. */
  mount?(el: HTMLElement, ctx: ComponentRenderContext): ComponentMountHandle | void;
}

export interface ComponentRegistry {
  get(name: string): MdxComponentSpec | undefined;
  has(name: string): boolean;
  list(): MdxComponentSpec[];
}

/* ------------------------------------------------------------------ */
/* Configuration                                                        */
/* ------------------------------------------------------------------ */

export interface FeatureFlags {
  /** Modes the user may switch between. First entry is the fallback mode. */
  modes: EditorMode[];
  gfmTables: boolean;
  taskLists: boolean;
  strikethrough: boolean;
  autolinks: boolean;
  math: boolean;
  /** Render `mermaid` fenced code blocks as live diagrams in WYSIWYG and preview. */
  mermaid: boolean;
  callouts: boolean;
  codeBlocks: boolean;
  images: boolean;
  frontmatter: boolean;
  /** Raw HTML in content. In MDX syntax this means lowercase JSX intrinsic elements. */
  rawHtml: boolean;
  /** MDX syntax + registered components. When false the document is parsed as plain GFM. */
  customJsx: boolean;
  /** Allow unregistered JSX components (kept verbatim as raw islands). */
  unknownComponents: boolean;
  /** `import` / `export` statements. Never executed; only preserved. */
  allowEsm: boolean;
  /** `{expressions}` in content and non-literal attribute expressions. Never executed; only preserved. */
  allowExpressions: boolean;
  /** Markdown input rules (`# `, `> `, `**x**`, …) in WYSIWYG. */
  inputRules: boolean;
  /** Auto-close brackets, quotes, `**`, `` ` ``, `$`, «». */
  smartPairs: boolean;
  /**
   * Keep Tab and Shift-Tab in the text: they indent in source mode and never move focus.
   * Escape and then Tab leaves the editor.
   */
  tabIndents: boolean;
  /** Find and replace on Ctrl+F and Ctrl+H. When off, these keys are left to the browser or the host app. */
  findReplace: boolean;
  zwnjShortcuts: boolean;
  showInvisibles: boolean;
  /** Defaults to true for Persian content. */
  normalizePersianOnPaste: boolean;
  /** Normalize Arabic-Indic / Latin digits on paste. `keep` leaves digits untouched. */
  pasteDigits: "keep" | "persian" | "latin";
  scrollSync: boolean;
  /** Justify prose in visual editing and rendered output. Source text stays start-aligned. */
  justifyParagraphs: boolean;
  spellcheck: boolean;
  sourceLineNumbers: boolean;
  sourceActiveLine: boolean;
  sourceWordWrap: boolean;
  sourceMonospace: boolean;
}

export interface StatusBarConfig {
  wordCount: boolean;
  mode: boolean;
  dir: boolean;
  zwnjIndicator: boolean;
  diagnostics: boolean;
}

/** `"|"` is a group separator inside a toolbar row. */
export type ToolbarItemId = CommandId | "mode" | "fullscreen" | "help" | "|" | (string & {});

export interface ChromeConfig {
  toolbar: ToolbarVariant | ToolbarItemId[];
  bubbleMenu: boolean;
  slashMenu: boolean;
  modeSwitcher: boolean | EditorMode[];
  statusBar: boolean | Partial<StatusBarConfig>;
  blockHandles: boolean;
  /** Collapsible list of headings beside or above the editing surface. */
  outline: boolean;
  outlineLayout?: "auto" | "floating" | "docked";
}

export interface LayoutConfig {
  minHeight: string;
  maxHeight: string;
  /** Fixed height. When set, the editor scrolls internally. */
  height: string;
  /** Below this container width, `split` renders as Source/Preview tabs. */
  splitCollapseWidthPx: number;
  toolbarOverflow: ToolbarOverflow;
  contentMaxWidth: string;
  /** Initial split ratio of the source pane (0..1). */
  splitRatio: number;
  /** Auto follows document prose, falling back to the content direction when there are no letters. */
  lineNumberPosition: "auto" | "left" | "right";
  /** Text size as a multiple of `--rst-font-size`, from 0.5 to 2. The toolbar keeps its size. */
  zoom: number;
  /** Multiplies the line height and the space between blocks, from 0.7 to 1.5. */
  lineSpacing: number;
  /** Fonts for the document, tried before the theme's own. Empty keeps the theme's. */
  fontFamily: string;
  /** Fonts for code and monospace source, tried before the theme's own. */
  codeFontFamily: string;
}

export interface ToolbarItemSpec {
  id: string;
  label: string | Partial<Record<Locale, string>>;
  icon?: string;
  shortcut?: string;
  run(editor: EditorController): void;
  isActive?(editor: EditorController): boolean;
  isEnabled?(editor: EditorController): boolean;
}

export interface SlashCommandSpec {
  id: string;
  label: string | Partial<Record<Locale, string>>;
  /** Extra search terms in any locale. */
  keywords?: string[];
  icon?: string;
  group?: string;
  /** Either a built-in command or a markdown snippet to insert. */
  command?: CommandId;
  args?: CommandArgs[keyof CommandArgs];
  markdown?: string;
  run?(editor: EditorController): void;
}

export interface EditorExtensions {
  toolbarItems?: ToolbarItemSpec[];
  slashCommands?: SlashCommandSpec[];
  /** Extra CodeMirror extensions for the source engine (typed loosely to keep core CM-free). */
  source?: unknown[];
  /** Extra ProseMirror plugins for the WYSIWYG engine. */
  wysiwyg?: unknown[];
}

export interface EditorPreset {
  name: string;
  /** Preset this one extends. */
  extends?: EditorPresetName;
  mode?: EditorMode;
  features?: Partial<FeatureFlags>;
  chrome?: Partial<ChromeConfig>;
  layout?: Partial<LayoutConfig>;
  className?: string;
}

export type MessagesOverride = Partial<Record<string, string>>;

export interface EditorEventMap {
  change: { value: string; dirty: boolean };
  modeChange: { mode: EditorMode; previous: EditorMode };
  /** The user changed a layout option in the View options menu. Not sent for `updateOptions`. */
  layoutChange: { layout: Partial<LayoutConfig> };
  /** Fired when a mode switch is refused (e.g. broken MDX). */
  modeBlocked: { requested: EditorMode; diagnostics: Diagnostic[] };
  diagnostics: { diagnostics: Diagnostic[] };
  selectionChange: SelectionInfo;
  focus: undefined;
  blur: undefined;
  uploadStart: { id: string; file: File };
  uploadProgress: { id: string; fraction: number };
  uploadEnd: { id: string; ref?: AssetRef; error?: unknown };
  ready: undefined;
  destroy: undefined;
}

export type EditorEventName = keyof EditorEventMap;

export interface EditorOptions {
  preset?: EditorPresetName | EditorPreset;
  /**
   * Document format. `md` parses plain Markdown (raw HTML as `html` nodes, `{`/`<` are
   * ordinary text) and forces `customJsx`, `allowEsm` and `allowExpressions` off. Default `mdx`.
   */
  format?: DocumentFormat;
  value?: string;
  mode?: EditorMode;
  /** Interface language. Defaults to English. */
  locale?: Locale;
  /** BCP 47 document language, independent of the toolbar locale. Defaults to the locale. */
  contentLanguage?: string;
  messages?: MessagesOverride;
  /** Fallback for neutral blocks. Defaults to the direction of the content language. */
  dir?: TextDirection;
  /** Direction of UI chrome (toolbar, menus). Defaults to the locale direction. */
  uiDir?: TextDirection;
  placeholder?: string;
  readOnly?: boolean;
  theme?: ThemeName;
  /** Mermaid palette and shapes. The light or dark variant follows the editor. */
  mermaidStyle?: MermaidStyle;
  className?: string;
  features?: Partial<FeatureFlags>;
  chrome?: Partial<ChromeConfig>;
  layout?: Partial<LayoutConfig>;
  components?: MdxComponentSpec[];
  assets?: AssetAdapter;
  /**
   * Route undo and redo to the host and keep no history in the editor. Apply the result
   * with `setValue(text, { revealChange: true })`. Read once, when the editor is created.
   */
  history?: HistoryAdapter;
  extensions?: EditorExtensions;
  /** Inject the stylesheet automatically. Set false when importing `@raasta/editor/style.css`. */
  injectStyles?: boolean | { root: Document | ShadowRoot };
  /** Name used for the hidden form value of the custom element. */
  name?: string;
  onChange?(value: string, editor: EditorController): void;
  /** Additive: CSP nonce for the `<style>` fallback when `adoptedStyleSheets` is unavailable. */
  styleNonce?: string;
  /**
   * Additive: base URL serving KaTeX woff2 fonts for injected styles (e.g. a webview URI).
   * Defaults to the fonts bundled in `@raasta/renderer` (no third-party requests); `false` omits `@font-face`.
   */
  katexFontsUrl?: string | false;
  /** Additive: open a link the user activated (preview click, Mod-click). Default: `window.open(href, "_blank", "noopener")`. */
  onOpenLink?(href: string): void;
}

/** Fully resolved options: every flag concrete, preset applied. */
export interface ResolvedEditorOptions {
  presetName: string;
  format: DocumentFormat;
  value: string;
  mode: EditorMode;
  locale: Locale;
  contentLanguage: string;
  messages: Messages;
  dir: TextDirection;
  uiDir: TextDirection;
  placeholder: string;
  readOnly: boolean;
  theme: ThemeName;
  mermaidStyle: MermaidStyle;
  className: string;
  features: FeatureFlags;
  chrome: Omit<ChromeConfig, "statusBar" | "modeSwitcher" | "toolbar"> & {
    toolbar: ToolbarItemId[] | "floating" | "none";
    toolbarVariant: ToolbarVariant | "custom";
    statusBar: StatusBarConfig | false;
    modeSwitcher: EditorMode[] | false;
  };
  layout: LayoutConfig;
  components: MdxComponentSpec[];
  assets: AssetAdapter | undefined;
  history?: HistoryAdapter;
  extensions: EditorExtensions;
  injectStyles: boolean | { root: Document | ShadowRoot };
  name: string | undefined;
  /** Additive (see `EditorOptions`). */
  styleNonce?: string;
  katexFontsUrl?: string | false;
  onOpenLink?(href: string): void;
}

/* ------------------------------------------------------------------ */
/* i18n                                                                 */
/* ------------------------------------------------------------------ */

export type Messages = Record<string, string>;

/* ------------------------------------------------------------------ */
/* Selection / engine contract                                          */
/* ------------------------------------------------------------------ */

export interface SelectionInfo {
  /** 1-based source line at the cursor (approximate in WYSIWYG, from block positions). */
  line: number;
  /** Effective direction of the block at the cursor. */
  dir: TextDirection;
  /** Explicit override on the current block, if any. */
  dirOverride: BlockDirection;
  empty: boolean;
  /** Commands currently active at the selection (bold, heading, …) for toolbar state. */
  active: Partial<Record<CommandId, boolean | string | number>>;
  /** Characters/words in the selection; 0 when empty. */
  selectedChars: number;
  /** True when the cursor is directly after or before a ZWNJ. */
  nearZwnj: boolean;
}

export interface EngineContext {
  options: ResolvedEditorOptions;
  pipeline: MdxPipeline;
  registry: ComponentRegistry;
  /** Translate a message key; falls back to the key. */
  t(key: string, params?: Record<string, string | number>): string;
  /** The engine's content changed (controller pulls `getValue()` lazily). */
  onChange(): void;
  onSelectionChange(info: SelectionInfo): void;
  onFocus(): void;
  onBlur(): void;
  /** Ask the controller to change mode (e.g. `Mod-/`). */
  requestMode(mode: EditorMode): void;
  /** Ask the controller to upload files (paste / drop); resolves with refs in order. */
  uploadFiles(files: File[]): Promise<AssetRef[]>;
  /** Ask the controller to open the host picker. */
  pickAssets(kind: AssetKind): Promise<AssetRef[] | null>;
  /** The controller instance for extension callbacks. */
  editor: EditorController;
  /** Additive: open a link through the host hook (`EditorOptions.onOpenLink`); never call `window.open` directly. */
  openLink?(href: string): void;
}

export interface FindQuery {
  text: string;
  /** With `regexp`, `$1` and `$&` insert what was found. */
  replace: string;
  /** When off, Arabic and Persian forms of yeh and kaf also match each other. */
  matchCase: boolean;
  wholeWord: boolean;
  regexp: boolean;
}

export interface FindState {
  total: number;
  /** 1-based number of the match that is selected; 0 when none is. */
  current: number;
  /** False when the query is a broken regular expression. */
  valid: boolean;
}

export interface EngineFind {
  /** Highlight every match, or none for `null`. Does not move the selection. */
  setQuery(query: FindQuery | null): void;
  getState(): FindState;
  /** Select the next (1) or previous (-1) match, or with 0 the one at the selection or after it. Never takes focus. */
  move(dir: -1 | 0 | 1): void;
  /** Replace the selected match and go to the next one. */
  replace(): void;
  /** Replace every match in one undo step. */
  replaceAll(): void;
  /** The selected text, or an empty string when it covers more than one line. */
  selectedText(): string;
}

export interface EditorEngine {
  readonly kind: "source" | "wysiwyg";
  readonly dom: HTMLElement;
  getValue(): string;
  /** Replace content. `addToHistory: false` resets history (used when switching modes). */
  setValue(value: string, opts?: { addToHistory?: boolean; revealChange?: boolean }): void;
  focus(): void;
  hasFocus(): boolean;
  exec<C extends CommandId>(command: C, args?: CommandArg<C>): boolean;
  can(command: CommandId): boolean;
  getSelectionInfo(): SelectionInfo;
  /** 1-based source line of the top of the viewport (mode switch / scroll sync). */
  getTopLine(): number;
  scrollToLine(line: number): void;
  /** Place the cursor at the start of a 1-based source line, scrolling to it unless `scroll` is false. */
  setCursorLine(line: number, opts?: { scroll?: boolean }): void;
  insertText(text: string): void;
  /** Parse and insert a markdown snippet at the selection. */
  insertMarkdown(markdown: string): void;
  /** Called when options change at runtime. Engines reconfigure in place where possible. */
  updateOptions(options: ResolvedEditorOptions): void;
  /** Source engine only: current diagnostics. */
  getDiagnostics?(): Diagnostic[];
  /** Optional scroll container for exact split synchronization at document boundaries. */
  readonly scrollDOM?: HTMLElement;
  /** Source engine only: subscribe to viewport scroll for split sync. */
  onScroll?(cb: (topLine: number) => void): () => void;
  /** Without it the editor offers no find and replace while this engine is active. */
  readonly find?: EngineFind;
  destroy(): void;
}

export type EngineFactory = (parent: HTMLElement, value: string, ctx: EngineContext) => EditorEngine;

/* ------------------------------------------------------------------ */
/* Controller                                                           */
/* ------------------------------------------------------------------ */

export interface ModeSwitchResult {
  ok: boolean;
  mode: EditorMode;
  diagnostics: Diagnostic[];
}

export interface EditorController {
  readonly root: HTMLElement;
  getValue(): string;
  /**
   * Replace the text with a minimal edit that keeps the caret. `revealChange` moves the caret
   * to the end of the changed text and scrolls it into view instead, as an undo does.
   */
  setValue(value: string, opts?: { emit?: boolean; markClean?: boolean; revealChange?: boolean }): void;
  getMode(): EditorMode;
  /** Refuses with diagnostics when leaving source for WYSIWYG with invalid MDX (unless `force`). */
  setMode(mode: EditorMode, opts?: { force?: boolean }): ModeSwitchResult;
  validate(): Diagnostic[];
  isDirty(): boolean;
  markClean(): void;
  focus(): void;
  exec<C extends CommandId>(command: C, args?: CommandArg<C>): boolean;
  can(command: CommandId): boolean;
  insertText(text: string): void;
  insertMarkdown(markdown: string): void;
  getSelectionInfo(): SelectionInfo;
  getOptions(): ResolvedEditorOptions;
  /** Merge new options at runtime (preset, features, chrome, locale, …). */
  updateOptions(options: Partial<EditorOptions>): void;
  /** Open the find box, with `replace` its replace row too. False when `features.findReplace` is off. */
  openFind(opts?: { replace?: boolean }): boolean;
  on<E extends EditorEventName>(event: E, handler: (payload: EditorEventMap[E]) => void): () => void;
  /** Escape hatch for tests and advanced hosts. */
  getEngine(): EditorEngine | null;
  destroy(): void;
}

/* ------------------------------------------------------------------ */
/* MDX pipeline                                                         */
/* ------------------------------------------------------------------ */

export interface PipelineOptions {
  /**
   * Document format; decides escaping on serialize (`{`/`<` are escaped only in MDX).
   * `md` implies `mdx: false`.
   */
  format: DocumentFormat;
  gfm: boolean;
  /** GFM tables (subset of gfm). */
  tables: boolean;
  taskLists: boolean;
  strikethrough: boolean;
  autolinks: boolean;
  math: boolean;
  frontmatter: boolean;
  callouts: boolean;
  /** Parse MDX syntax (JSX + expressions + ESM). Ignored (false) when `format` is `md`. */
  mdx: boolean;
  rawHtml: boolean;
  allowEsm: boolean;
  allowExpressions: boolean;
  unknownComponents: boolean;
  registry?: ComponentRegistry;
}

export interface ParseResult {
  /** Null only when the source has a fatal syntax error. */
  tree: Root | null;
  diagnostics: Diagnostic[];
  /** No error-severity diagnostics. */
  ok: boolean;
}

export interface SerializeOptions {
  /** Prefer `-` or `*` for bullets etc.; defaults keep output stable for golden tests. */
  bullet?: "-" | "*" | "+";
  emphasis?: "*" | "_";
  strong?: "*" | "_";
  fence?: "`" | "~";
}

export interface MdxPipeline {
  readonly options: PipelineOptions;
  parse(source: string): ParseResult;
  /** Serialize an mdast tree (or fragment) to MDX/Markdown. */
  serialize(tree: Root, opts?: SerializeOptions): string;
  validate(source: string): Diagnostic[];
}
