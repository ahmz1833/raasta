import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from "@codemirror/commands";
import { deleteMarkupBackward, insertNewlineContinueMarkup } from "@codemirror/lang-markdown";
import { indentUnit } from "@codemirror/language";
import { lintKeymap } from "@codemirror/lint";
import { gotoLine, highlightSelectionMatches, selectNextOccurrence, selectSelectionMatches } from "@codemirror/search";
import { Compartment, EditorSelection, EditorState, Prec, Text, type ChangeSpec, type Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as placeholderExt,
  type Command,
  type KeyBinding,
} from "@codemirror/view";
import {
  COMMAND_KEYS,
  detectDocumentDirection,
  HEADING_KEY_PREFIX,
  MODE_KEYS,
  type CommandArg,
  type CommandId,
  type Diagnostic,
  type EditorEngine,
  type EngineContext,
  type EngineFactory,
  type EngineFind,
  type FeatureFlags,
  type ResolvedEditorOptions,
  type SelectionInfo,
} from "@raasta/core";
import { autocompleteExtension } from "./autocomplete.js";
import { baseDirection, bidiExtension } from "./bidi.js";
import { buildCommand, canToggleLineDirection, featureAllows, imageMarkdown, inTable, insertZwnj, isTableOp, toggleInline, type CommandEnv } from "./commands.js";
import { SourceFind } from "./find.js";
import { invisiblesExtension } from "./invisibles.js";
import { markdownSupport, type LanguageFeatures } from "./language.js";
import { linkClickExtension } from "./links.js";
import { DiagnosticsCache, forceLinting, lintExtension, syncLintDiagnostics } from "./lint.js";
import { isBlank, parsePrefix, selectedLines, type LinePrefix } from "./markup.js";
import { pasteExtension } from "./paste.js";
import { selectionInfo } from "./selection.js";
import { enclosing, inVerbatimContext, treeUpTo } from "./syntax.js";
import { themeExtension } from "./theme.js";

const PAIR_CHARS = ["(", "[", "{", '"', "'", "«", "“", "‘", "`"];

function viewOption(feature: Extract<keyof FeatureFlags, `source${string}`>, extension: Extension) {
  return { feature, extension, compartment: new Compartment() };
}

const VIEW_OPTIONS: Partial<Record<CommandId, ReturnType<typeof viewOption>>> = {
  toggleLineNumbers: viewOption("sourceLineNumbers", lineNumbers()),
  toggleActiveLine: viewOption("sourceActiveLine", [highlightActiveLine(), highlightActiveLineGutter()]),
  toggleWordWrap: viewOption("sourceWordWrap", EditorView.lineWrapping),
  toggleMonospace: viewOption("sourceMonospace", EditorView.editorAttributes.of({ class: "rst-source-mono" })),
};

const CM_PHRASES: Record<string, string> = {
  close: "cm.close",
  "Go to line": "cm.goToLine",
  go: "cm.go",
  Diagnostics: "cm.diagnostics",
  "No diagnostics": "cm.noDiagnostics",
};

/** CodeMirror's search keys without its own find panel; the editor shell has one for every mode. */
const SELECTION_KEYS: KeyBinding[] = [
  { key: "Mod-Shift-l", run: selectSelectionMatches },
  { key: "Mod-Alt-g", run: gotoLine },
  { key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
];

/** `format` is read structurally so this works before and after core adds the option. */
export function documentFormat(options: ResolvedEditorOptions): "md" | "mdx" {
  return (options as { format?: string }).format === "md" ? "md" : "mdx";
}

export function effectiveFeatures(options: ResolvedEditorOptions): FeatureFlags {
  const f = options.features;
  return documentFormat(options) === "md" ? { ...f, customJsx: false } : f;
}

/** Smallest single replacement turning `a` into `b`; never splits a surrogate pair. */
export function minimalChange(a: string, b: string): { from: number; to: number; insert: string } | null {
  if (a === b) return null;
  const max = Math.min(a.length, b.length);
  let start = 0;
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  if (start > 0 && isHighSurrogate(a.charCodeAt(start - 1))) start--;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
    endA--;
    endB--;
  }
  if (endA < a.length && isLowSurrogate(a.charCodeAt(endA))) {
    endA++;
    endB++;
  }
  return { from: start, to: endA, insert: b.slice(start, endB) };
}

function isHighSurrogate(c: number): boolean {
  return c >= 0xd800 && c <= 0xdbff;
}

function isLowSurrogate(c: number): boolean {
  return c >= 0xdc00 && c <= 0xdfff;
}

function languageKey(f: LanguageFeatures): string {
  return [f.gfmTables, f.taskLists, f.strikethrough, f.autolinks, f.math, f.frontmatter, f.customJsx, f.rawHtml].join();
}

/** CRLF documents keep CRLF on edit; mixed endings are preserved only while unedited. */
function lineSeparatorFor(value: string): string | undefined {
  if (!value.includes("\r\n")) return undefined;
  return /\r(?!\n)|(?<!\r)\n/.test(value) ? undefined : "\r\n";
}

/** Where a line's own text starts, after any quote markers, and how far it is indented there. */
function itemPosition(text: string): { prefix: LinePrefix; quote: string; start: number; indent: number } {
  const prefix = parsePrefix(text);
  const quoted = prefix.quote !== "";
  return {
    prefix,
    quote: prefix.quote.replace(/[ \t]/g, ""),
    start: quoted ? prefix.indent.length + prefix.quote.length : 0,
    indent: quoted ? prefix.inner.length : prefix.indent.length,
  };
}

/** Tab/Shift-Tab on list items nest/unnest them by the parent marker width. */
function indentList(dir: 1 | -1): Command {
  return (view) => {
    const { state } = view;
    const lines = selectedLines(state).filter((l) => !isBlank(l.text.slice(itemPosition(l.text).start)));
    if (!lines.length || !lines.every((l) => parsePrefix(l.text).list)) return false;
    if (state.readOnly) return true;
    const changes: ChangeSpec[] = [];
    for (const line of lines) {
      const { prefix: p, quote, start, indent } = itemPosition(line.text);
      const from = line.from + start;
      let width = p.list.length;
      let remove = Math.min(indent, 2);
      for (let n = line.number - 1; n >= 1; n--) {
        const text = state.doc.line(n).text;
        const q = itemPosition(text);
        if (q.quote !== quote) {
          if (dir < 0 && q.quote.startsWith(quote)) continue;
          break;
        }
        if (!q.prefix.list) {
          if (dir < 0 || isBlank(text.slice(q.start))) continue;
          break;
        }
        if (dir > 0 && q.indent === indent) {
          width = q.prefix.list.length;
          break;
        }
        if (q.indent < indent) {
          remove = indent - q.indent;
          break;
        }
      }
      // The first space after `>` belongs to the quote, not to the item.
      if (dir > 0) changes.push({ from, insert: " ".repeat(p.quote.endsWith(">") ? width + 1 : width) });
      else if (indent) changes.push({ from, to: from + remove });
    }
    if (changes.length) view.dispatch({ changes, userEvent: dir > 0 ? "indent" : "delete.dedent" });
    return true;
  };
}

/** Indents whole lines, after the markers when they are in a quote. */
function shiftLines(dir: 1 | -1): Command {
  return (view) => {
    const { state } = view;
    const { from, to, head } = state.selection.main;
    if (!enclosing(treeUpTo(state, to), from, to, "Blockquote")) return (dir > 0 ? indentMore : indentLess)(view);
    if (state.readOnly) return false;
    const unit = state.facet(indentUnit);
    const changes: ChangeSpec[] = [];
    for (const line of selectedLines(state)) {
      const { prefix, start } = itemPosition(line.text);
      const at = line.from + start;
      if (dir > 0) changes.push({ from: at, insert: prefix.quote.endsWith(">") ? ` ${unit}` : unit });
      else {
        const extra = /^(?:\t| *)/.exec(line.text.slice(start))![0];
        const size = Math.min(extra.length, unit.length);
        if (size) changes.push({ from: at, to: at + size });
      }
    }
    if (changes.length) {
      const set = state.changes(changes);
      view.dispatch({
        changes: set,
        // A caret right after the markers stays with the text it was in front of.
        selection: from === to ? EditorSelection.cursor(set.mapPos(head, 1)) : undefined,
        userEvent: dir > 0 ? "indent" : "delete.dedent",
      });
    }
    return true;
  };
}

function shiftCode(dir: 1 | -1): Command {
  return (view) => {
    const { state } = view;
    const head = state.selection.main.head;
    return enclosing(treeUpTo(state, head), head, head, "FencedCode") ? shiftLines(dir)(view) : false;
  };
}

/** Tab inside plain text: at the caret, or on every line of a selection. */
const indentText: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  if (!state.selection.main.empty) return shiftLines(1)(view);
  view.dispatch(state.replaceSelection(state.facet(indentUnit)), { scrollIntoView: true, userEvent: "input" });
  return true;
};

class SourceEngine implements EditorEngine {
  readonly kind = "source" as const;
  readonly dom: HTMLElement;
  private view: EditorView;
  private options: ResolvedEditorOptions;
  /** Features adjusted for the document format (plain `.md` has no JSX). */
  private features: FeatureFlags;
  private showInvisibles: boolean;
  /** The exact input while unedited, so `getValue()` is byte-identical even for mixed line endings. */
  private pristine: string | null;
  private silent = false;
  private destroyed = false;
  private diagnostics: DiagnosticsCache;
  private scrollCleanup = new Set<() => void>();
  private offModeBlocked?: () => void;
  private langKey: string;
  private gutterTimer?: ReturnType<typeof setTimeout>;

  private readonly finder = new SourceFind(() => this.view);
  readonly find: EngineFind = this.finder;

  private readonly compartments = {
    language: new Compartment(),
    readOnly: new Compartment(),
    invisibles: new Compartment(),
    smartPairs: new Compartment(),
    zwnj: new Compartment(),
    placeholder: new Compartment(),
    attributes: new Compartment(),
    phrases: new Compartment(),
    direction: new Compartment(),
    lineSeparator: new Compartment(),
    cspNonce: new Compartment(),
    extra: new Compartment(),
  };

  constructor(
    parent: HTMLElement,
    value: string,
    private ctx: EngineContext,
  ) {
    this.options = ctx.options;
    this.features = effectiveFeatures(ctx.options);
    this.showInvisibles = ctx.options.features.showInvisibles;
    this.pristine = value;
    this.langKey = languageKey(this.features);
    this.diagnostics = new DiagnosticsCache(() => this.ctx.pipeline);
    this.dom = parent.ownerDocument.createElement("div");
    this.dom.className = "rst-source";
    this.syncWrapper();
    parent.appendChild(this.dom);
    this.view = new EditorView({ state: this.createState(value), parent: this.dom });
    this.syncGutter();
    this.syncLint();
    this.offModeBlocked = ctx.editor?.on?.("modeBlocked", ({ diagnostics }) => {
      if (this.destroyed) return;
      this.syncLint();
      const first = diagnostics.find((d) => d.severity === "error") ?? diagnostics[0];
      if (!first) return;
      const pos = Math.max(0, Math.min(first.from, this.view.state.doc.length));
      this.view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "center" }) });
    });
  }

  /* ---------------------------- setup ---------------------------- */

  private commandEnv(): CommandEnv {
    return { t: (k, p) => this.ctx.t(k, p), features: this.features, registry: this.ctx.registry };
  }

  private syncWrapper(): void {
    this.dom.dataset.readonly = String(this.options.readOnly);
    this.dom.dataset.invisibles = String(this.showInvisibles);
  }

  private syncGutter(): void {
    clearTimeout(this.gutterTimer);
    const position = this.options.layout.lineNumberPosition;
    this.dom.dataset.lineNumberPosition = this.features.sourceLineNumbers ? position : "hidden";
    if (position === "auto" && this.features.sourceLineNumbers) {
      this.dom.dataset.documentDir = detectDocumentDirection(this.getValue(), this.options.dir);
    }
    this.view.requestMeasure();
  }

  private readOnlyExt(): Extension {
    const ro = this.options.readOnly;
    return [EditorState.readOnly.of(ro), EditorView.editable.of(!ro)];
  }

  private smartPairsExt(): Extension {
    if (!this.features.smartPairs) return [];
    const brackets = this.features.math ? [...PAIR_CHARS, "$"] : PAIR_CHARS;
    return [
      Prec.highest(EditorState.languageData.of(() => [{ closeBrackets: { brackets } }])),
      // Runs before closeBrackets' handler: inside code/math every character is literal.
      Prec.highest(
        EditorView.inputHandler.of((view, from, to, text) => {
          if (view.state.readOnly || view.compositionStarted || !brackets.includes(text)) return false;
          if (!inVerbatimContext(view.state, from)) {
            const selection = view.state.selection.main;
            if (text !== "`" || from === to || selection.from !== from || selection.to !== to) return false;
            view.dispatch(toggleInline(view.state, "code"));
            return true;
          }
          view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + 1 }, userEvent: "input.type" });
          return true;
        }),
      ),
      closeBrackets(),
      keymap.of(closeBracketsKeymap),
    ];
  }

  private zwnjExt(): Extension {
    if (!this.features.zwnjShortcuts) return [];
    const run: Command = (view) => {
      if (view.state.readOnly) return true;
      view.dispatch(insertZwnj(view.state));
      return true;
    };
    return Prec.highest(keymap.of((COMMAND_KEYS.insertZwnj ?? []).map((key) => ({ key, run, preventDefault: true }))));
  }

  private placeholderExt(): Extension {
    const text = this.options.placeholder || this.ctx.t("placeholder");
    return text ? placeholderExt(text) : [];
  }

  private attributesExt(): Extension {
    return [
      EditorView.contentAttributes.of({
        spellcheck: String(this.features.spellcheck),
        autocorrect: "off",
        autocapitalize: "off",
        lang: this.options.contentLanguage,
        "aria-label": this.ctx.t("editor.label"),
      }),
      EditorView.editorAttributes.of({ dir: this.options.dir }),
    ];
  }

  private phrasesExt(): Extension {
    const phrases: Record<string, string> = {};
    for (const [phrase, key] of Object.entries(CM_PHRASES)) {
      const v = this.ctx.t(key);
      if (v !== key) phrases[phrase] = v;
    }
    return EditorState.phrases.of(phrases);
  }

  private lineSeparatorExt(value: string): Extension {
    const sep = lineSeparatorFor(value);
    return sep ? EditorState.lineSeparator.of(sep) : [];
  }

  private cspNonceExt(): Extension {
    return this.options.styleNonce ? EditorView.cspNonce.of(this.options.styleNonce) : [];
  }

  private syncLint(): void {
    syncLintDiagnostics(this.view, this.diagnostics, (k, p) => this.ctx.t(k, p));
  }

  private keymapExt(): Extension {
    const bindings: KeyBinding[] = [];
    const bind = (key: string, run: Command) => bindings.push({ key, run, preventDefault: true });
    for (const [command, keys] of Object.entries(COMMAND_KEYS) as Array<[CommandId, string[]]>) {
      if (command === "insertZwnj") continue;
      for (const key of keys) bind(key, () => this.exec(command));
    }
    for (let level = 1; level <= 6; level++) {
      bind(HEADING_KEY_PREFIX + level, () => this.exec("heading", { level: level as 1 }));
    }
    for (const [key, mode] of Object.entries(MODE_KEYS)) {
      bind(key, () => {
        this.ctx.requestMode(mode === "toggle-source" ? "wysiwyg" : mode);
        return true;
      });
    }
    return [
      Prec.high(keymap.of(bindings)),
      Prec.high(
        keymap.of([
          { key: "Enter", run: insertNewlineContinueMarkup },
          { key: "Backspace", run: deleteMarkupBackward },
          { key: "Tab", run: (v) => shiftCode(1)(v) || indentList(1)(v) || (this.features.tabIndents && indentText(v)) },
          {
            key: "Shift-Tab",
            run: (v) => shiftCode(-1)(v) || indentList(-1)(v) || (this.features.tabIndents && shiftLines(-1)(v)),
          },
        ]),
      ),
      keymap.of([...completionKeymap, ...SELECTION_KEYS, ...historyKeymap, ...lintKeymap, ...defaultKeymap]),
    ];
  }

  private createState(value: string): EditorState {
    const o = this.options;
    const c = this.compartments;
    const extensions: Extension[] = [
      c.cspNonce.of(this.cspNonceExt()),
      c.lineSeparator.of(this.lineSeparatorExt(value)),
      c.language.of(markdownSupport(this.features)),
      o.history ? [] : history(),
      drawSelection(),
      dropCursor(),
      ...Object.values(VIEW_OPTIONS).map(({ compartment, extension, feature }) =>
        compartment.of(this.features[feature] ? extension : []),
      ),
      indentUnit.of("  "),
      this.finder.extension(),
      highlightSelectionMatches(),
      linkClickExtension(() => this.ctx.openLink),
      c.zwnj.of(this.zwnjExt()),
      this.keymapExt(),
      c.smartPairs.of(this.smartPairsExt()),
      c.readOnly.of(this.readOnlyExt()),
      c.placeholder.of(this.placeholderExt()),
      c.attributes.of(this.attributesExt()),
      c.phrases.of(this.phrasesExt()),
      c.direction.of(baseDirection.of(o.dir)),
      bidiExtension(),
      c.invisibles.of(this.showInvisibles ? invisiblesExtension() : []),
      themeExtension(),
      lintExtension(this.diagnostics, () => (k, p) => this.ctx.t(k, p)),
      autocompleteExtension(() => ({
        registry: this.ctx.registry,
        locale: this.options.locale,
        jsx: this.features.customJsx,
        callouts: this.features.callouts,
        t: (k) => this.ctx.t(k),
      })),
      pasteExtension(() => ({
        features: this.features,
        pipeline: this.ctx.pipeline,
        canUpload: !!this.options.assets?.upload,
        uploadFiles: (files) => this.ctx.uploadFiles(files),
        t: (k, p) => this.ctx.t(k, p),
        alive: () => !this.destroyed,
      })),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !this.silent) {
          this.pristine = null;
          if (this.features.sourceLineNumbers && this.options.layout.lineNumberPosition === "auto") {
            // Avoid rescanning a long document on every keystroke or during a burst of IME updates.
            clearTimeout(this.gutterTimer);
            this.gutterTimer = setTimeout(() => this.syncGutter(), 180);
          }
          this.ctx.onChange();
        }
        if (u.docChanged || u.selectionSet) this.ctx.onSelectionChange(this.getSelectionInfo(u.state));
        if (u.focusChanged) {
          if (u.view.hasFocus) this.ctx.onFocus();
          else this.ctx.onBlur();
        }
      }),
      c.extra.of((o.extensions.source ?? []) as Extension[]),
    ];
    return EditorState.create({ doc: value, extensions });
  }

  /* ---------------------------- engine API ---------------------------- */

  getValue(): string {
    // `sliceDoc` honours the configured line separator (CRLF documents stay CRLF).
    return this.pristine ?? this.view.state.sliceDoc();
  }

  setValue(value: string, opts?: { addToHistory?: boolean; revealChange?: boolean }): void {
    this.silent = true;
    try {
      if (opts?.addToHistory === false) {
        this.view.setState(this.createState(value));
      } else {
        // External edits (e.g. a VS Code document sync) arrive here: apply only the differing
        // span so selection, scroll anchor and undo history stay meaningful.
        const state = this.view.state;
        const sepEffects =
          (lineSeparatorFor(value) ?? null) !== (state.facet(EditorState.lineSeparator) ?? null)
            ? [this.compartments.lineSeparator.reconfigure(this.lineSeparatorExt(value))]
            : [];
        // Positions count every line break as one character, so diff on `\n`-joined text.
        const current = state.doc.sliceString(0, state.doc.length, "\n");
        const change = minimalChange(current, value.replace(/\r\n?/g, "\n"));
        if (change || sepEffects.length) {
          this.view.dispatch({
            changes: change ? { from: change.from, to: change.to, insert: Text.of(change.insert.split("\n")) } : undefined,
            selection: change && opts?.revealChange ? EditorSelection.cursor(change.from + change.insert.length) : undefined,
            scrollIntoView: !!change && !!opts?.revealChange,
            effects: sepEffects,
            userEvent: "input.external",
          });
        }
      }
    } finally {
      this.silent = false;
    }
    this.pristine = value;
    this.syncGutter();
    this.diagnostics.reset();
    this.syncLint();
    this.ctx.onSelectionChange(this.getSelectionInfo());
  }

  focus(): void {
    this.view.focus();
  }

  hasFocus(): boolean {
    return this.view.hasFocus;
  }

  can(command: CommandId): boolean {
    const state = this.view.state;
    if (command === "toggleInvisibles" || VIEW_OPTIONS[command]) return true;
    if (state.readOnly) return false;
    if (!featureAllows(command, this.features)) return false;
    switch (command) {
      case "toggleDir":
        return canToggleLineDirection(state);
      case "undo":
        return this.options.history ? (this.options.history.canUndo?.() ?? true) : undoDepth(state) > 0;
      case "redo":
        return this.options.history ? (this.options.history.canRedo?.() ?? true) : redoDepth(state) > 0;
      case "bold":
      case "italic":
      case "strike":
      case "link":
      case "inlineMath": {
        const head = state.selection.main.head;
        const block = enclosing(treeUpTo(state, head), head, head, new Set(["FencedCode", "MathBlock", "FrontMatter", "Esm"]));
        return !block;
      }
      default:
        if (isTableOp(command)) return inTable(state);
        return true;
    }
  }

  exec<C extends CommandId>(command: C, args?: CommandArg<C>): boolean {
    const view = this.view;
    const option = VIEW_OPTIONS[command];
    if (option) {
      const enabled = !this.features[option.feature];
      this.features = { ...this.features, [option.feature]: enabled };
      view.dispatch({ effects: option.compartment.reconfigure(enabled ? option.extension : []) });
      if (command === "toggleLineNumbers") this.syncGutter();
      this.ctx.onSelectionChange(this.getSelectionInfo());
      return true;
    }
    if (command === "toggleInvisibles") {
      this.showInvisibles = !this.showInvisibles;
      this.syncWrapper();
      view.dispatch({ effects: this.compartments.invisibles.reconfigure(this.showInvisibles ? invisiblesExtension() : []) });
      this.ctx.onSelectionChange(this.getSelectionInfo());
      return true;
    }
    if (view.state.readOnly) return false;
    if (!featureAllows(command, this.features)) return false;
    switch (command) {
      case "undo":
      case "redo":
        if (this.options.history) {
          this.options.history[command as "undo" | "redo"]();
          return true;
        }
        return command === "undo" ? undo(view) : redo(view);
      case "image": {
        const a = args as CommandArg<"image">;
        if (!a?.src && this.options.assets?.openPicker) {
          void this.ctx.pickAssets("image").then((refs) => {
            if (!refs?.length || this.destroyed) return;
            const insert = refs.map((r) => imageMarkdown({ src: r.url, alt: r.alt ?? r.name ?? "", title: r.title })).join("\n");
            this.view.dispatch(this.view.state.update(this.view.state.replaceSelection(insert), { userEvent: "input", scrollIntoView: true }));
          });
          return true;
        }
        break;
      }
    }
    const spec = buildCommand(view.state, command, args, this.commandEnv());
    if (!spec) return false;
    view.dispatch(spec);
    return true;
  }

  getSelectionInfo(state: EditorState = this.view.state): SelectionInfo {
    return selectionInfo(state, this.showInvisibles, this.features);
  }

  get scrollDOM(): HTMLElement {
    return this.view.scrollDOM;
  }

  getTopLine(): number {
    const view = this.view;
    const rect = view.scrollDOM.getBoundingClientRect();
    const visibleTop = Math.max(rect.top, 0);
    const height = Math.max(0, visibleTop - view.documentTop);
    const block = view.lineBlockAtHeight(height);
    return view.state.doc.lineAt(block.from).number;
  }

  scrollToLine(line: number): void {
    const { height, maxHeight } = this.options.layout;
    const { scrollHeight, clientHeight } = this.view.scrollDOM;
    // A sized editor whose content fits has nothing to scroll; CodeMirror would scroll the host page instead.
    if ((height !== "auto" || maxHeight !== "none") && scrollHeight <= clientHeight) return;
    const doc = this.view.state.doc;
    const pos = doc.line(Math.max(1, Math.min(line, doc.lines))).from;
    this.view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start" }) });
  }

  setCursorLine(line: number, opts: { scroll?: boolean } = {}): void {
    const doc = this.view.state.doc;
    const pos = doc.line(Math.max(1, Math.min(line, doc.lines))).from;
    this.view.dispatch({
      selection: EditorSelection.cursor(pos),
      effects: opts.scroll === false ? [] : EditorView.scrollIntoView(pos, { y: "center" }),
    });
  }

  insertText(text: string): void {
    if (this.view.state.readOnly) return;
    this.view.dispatch(this.view.state.update(this.view.state.replaceSelection(text), { userEvent: "input", scrollIntoView: true }));
  }

  insertMarkdown(markdown: string): void {
    if (this.view.state.readOnly) return;
    const md = markdown.replace(/\n+$/, "");
    const blockish = md.includes("\n") || /^(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|```|~~~|\$\$|\||<[A-Za-z]|---)/.test(md);
    if (!blockish) return this.insertText(md);
    const state = this.view.state;
    const line = state.doc.lineAt(state.selection.main.from);
    const { from } = state.selection.main;
    const atLineStart = isBlank(state.sliceDoc(line.from, from));
    if (atLineStart && isBlank(line.text)) {
      this.view.dispatch({
        changes: { from: line.from, to: line.to, insert: md },
        selection: EditorSelection.cursor(line.from + md.length),
        userEvent: "input",
        scrollIntoView: true,
      });
      return;
    }
    const insert = `\n\n${md}\n`;
    const at = line.to;
    this.view.dispatch({
      changes: { from: at, insert },
      selection: EditorSelection.cursor(at + insert.length - 1),
      userEvent: "input",
      scrollIntoView: true,
    });
  }

  updateOptions(options: ResolvedEditorOptions): void {
    const prevLang = this.langKey;
    this.options = options;
    this.features = effectiveFeatures(options);
    this.showInvisibles = options.features.showInvisibles;
    this.langKey = languageKey(this.features);
    this.syncWrapper();
    this.diagnostics.reset();
    const c = this.compartments;
    const effects = [
      ...Object.values(VIEW_OPTIONS).map(({ compartment, extension, feature }) =>
        compartment.reconfigure(this.features[feature] ? extension : []),
      ),
      c.readOnly.reconfigure(this.readOnlyExt()),
      c.invisibles.reconfigure(this.showInvisibles ? invisiblesExtension() : []),
      c.smartPairs.reconfigure(this.smartPairsExt()),
      c.zwnj.reconfigure(this.zwnjExt()),
      c.placeholder.reconfigure(this.placeholderExt()),
      c.attributes.reconfigure(this.attributesExt()),
      c.phrases.reconfigure(this.phrasesExt()),
      c.direction.reconfigure(baseDirection.of(options.dir)),
      c.cspNonce.reconfigure(this.cspNonceExt()),
      c.extra.reconfigure((options.extensions.source ?? []) as Extension[]),
    ];
    // Swapping the language reparses the document, so only do it when the grammar changes.
    if (prevLang !== this.langKey) effects.push(c.language.reconfigure(markdownSupport(this.features)));
    this.view.dispatch({ effects });
    this.syncGutter();
    this.syncLint();
    this.ctx.onSelectionChange(this.getSelectionInfo());
  }

  getDiagnostics(): Diagnostic[] {
    return this.diagnostics.get(this.view.state.doc);
  }

  forceLinting(): void {
    this.diagnostics.reset();
    this.syncLint();
    forceLinting(this.view);
  }

  onScroll(cb: (topLine: number) => void): () => void {
    let frame = 0;
    const win = this.dom.ownerDocument.defaultView;
    const raf = (fn: () => void) => (win ? win.requestAnimationFrame(fn) : (fn(), 0));
    const target = this.view.scrollDOM;
    let lastScrollTop = target.scrollTop;
    const handler = () => {
      if (Math.abs(target.scrollTop - lastScrollTop) < 0.5) return;
      if (frame) return;
      frame = raf(() => {
        frame = 0;
        if (this.destroyed) return;
        const top = target.scrollTop;
        if (Math.abs(top - lastScrollTop) < 0.5) return;
        lastScrollTop = top;
        cb(this.getTopLine());
      });
    };
    target.addEventListener("scroll", handler, { passive: true });
    const cleanup = () => {
      target.removeEventListener("scroll", handler);
      if (frame) win?.cancelAnimationFrame(frame);
      this.scrollCleanup.delete(cleanup);
    };
    this.scrollCleanup.add(cleanup);
    return cleanup;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.gutterTimer);
    this.offModeBlocked?.();
    this.offModeBlocked = undefined;
    for (const fn of [...this.scrollCleanup]) fn();
    this.view.destroy();
    this.dom.remove();
  }

  /** Escape hatch for tests and advanced hosts. */
  get editorView(): EditorView {
    return this.view;
  }
}

export const createSourceEngine: EngineFactory = (parent, value, ctx) => new SourceEngine(parent, value, ctx);
