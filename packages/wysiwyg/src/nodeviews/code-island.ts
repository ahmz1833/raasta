import { EditorState as CMState, Compartment, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration as CMDecoration,
  EditorView as CMView,
  keymap as cmKeymap,
  placeholder as cmPlaceholder,
  type DecorationSet as CMDecorationSet,
  type KeyBinding,
  type ViewUpdate,
} from "@codemirror/view";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxHighlighting, bracketMatching } from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { codeHighlighter, FENCE_LANGUAGES, fenceLanguage } from "@raasta/core/code";
import { createCodeCopyButton, mountMermaidDiagram, renderToDom } from "@raasta/renderer";
import { exitCode } from "prosemirror-commands";
import { keymap } from "prosemirror-keymap";
import type { Node as PMNode } from "prosemirror-model";
import { Plugin, Selection, TextSelection, type Command } from "prosemirror-state";
import type { Decoration, DecorationSource, EditorView, NodeView } from "prosemirror-view";
import { historyCommand } from "../history.js";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { N } from "../schema-types.js";
import { computedDir, h } from "./dom.js";
import { renderTex } from "./katex.js";

export type IslandKind = "code" | "math" | "raw" | "frontmatter";

const ISLAND_KIND: Record<string, IslandKind> = {
  code_block: "code",
  math_block: "math",
  raw_block: "raw",
  frontmatter: "frontmatter",
};

export const ISLAND_TYPES = Object.keys(ISLAND_KIND);

const RAW_LABEL_KEY: Record<string, string> = {
  html: "island.rawHtml",
  jsx: "island.jsx",
  esm: "island.esm",
  expression: "island.expression",
  markdown: "island.markdown",
};

export const COMMON_LANGUAGES = [...FENCE_LANGUAGES, "mermaid"];

// CodeMirror's unlayered defaults take priority over the editor's scoped CSS layer.
const caret = "var(--rst-fg, #1f2328)";
const islandTheme = CMView.theme({
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--_mono)",
    lineHeight: "1.6",
  },
  ".cm-content": { padding: "0.875rem 0", caretColor: caret },
  ".cm-line": { padding: "0 1rem", direction: "ltr", textAlign: "left", unicodeBidi: "isolate" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: caret, borderRightColor: caret, borderInlineStartColor: caret },
});

interface FindRange {
  from: number;
  to: number;
  current: boolean;
}

const setFindRanges = StateEffect.define<FindRange[]>();

/** Find results come from the outer editor, whose decorations cannot reach the text in here. */
const findHighlights = StateField.define<CMDecorationSet>({
  create: () => CMDecoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(setFindRanges)) continue;
      return CMDecoration.set(
        effect.value.map((r) =>
          CMDecoration.mark({ class: r.current ? "rst-find-match rst-find-current" : "rst-find-match" }).range(r.from, r.to),
        ),
      );
    }
    return value.map(tr.changes);
  },
  provide: (field) => CMView.decorations.from(field),
});

function findRanges(source: DecorationSource): FindRange[] {
  const found: Decoration[] = [];
  source.forEachSet((set) => found.push(...set.find(undefined, undefined, (spec) => !!spec.find)));
  const current = found.find((d) => d.spec.find === "current");
  return found
    .filter((d) => d !== current)
    .map(({ from, to }) => ({ from, to, current: from === current?.from && to === current.to }))
    .sort((a, b) => a.from - b.from);
}

/** Scrolls to an offset in the block's text. CodeMirror may not have drawn that line yet. */
export function revealInIsland(dom: Node | null, offset: number): boolean {
  const editor = dom instanceof HTMLElement && dom.matches(".rst-island") ? dom.querySelector<HTMLElement>(".cm-editor") : null;
  const cm = editor && CMView.findFromDOM(editor);
  if (!cm) return false;
  cm.dispatch({ effects: CMView.scrollIntoView(Math.min(offset, cm.state.doc.length), { y: "nearest", yMargin: 140 }) });
  return true;
}

function languageFor(node: PMNode): Extension {
  const kind = ISLAND_KIND[node.type.name];
  if (kind === "raw") {
    const f = node.attrs.format;
    if (f === "html") return html();
    if (f === "markdown") return markdown();
    return javascript({ jsx: true, typescript: true });
  }
  if (kind === "frontmatter") return fenceLanguage("yaml") ?? [];
  if (kind !== "code") return [];
  return fenceLanguage(String(node.attrs.lang ?? "")) ?? [];
}

function islandPos(getPos: () => number | undefined): number {
  const pos = getPos();
  if (pos == null) throw new RangeError("Island node view lost its position");
  return pos;
}

/**
 * CodeMirror 6 embedded in ProseMirror (the canonical "embedded editor" pattern):
 * CM edits are forwarded as PM transactions, PM updates are diffed into CM, and
 * arrow keys / Backspace escape at the edges so the cursor is never trapped.
 */
export class CodeIslandView implements NodeView {
  dom: HTMLElement;
  private cm: CMView;
  private updating = false;
  private language = new Compartment();
  private cspNonce = new Compartment();
  private appliedNonce: string | undefined;
  private kind: IslandKind;
  private header: HTMLElement;
  private body: HTMLElement;
  private preview: HTMLElement | null = null;
  private rawFallback = false;
  private previewTimer?: ReturnType<typeof setTimeout>;
  private cancelRender?: () => void;
  private colorScheme?: MediaQueryList;
  private langInput: HTMLInputElement | null = null;
  private badge: HTMLElement | null = null;
  private found: FindRange[] = [];

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private pctx: WysiwygPluginContext,
    innerDecorations?: DecorationSource,
  ) {
    this.kind = ISLAND_KIND[node.type.name] ?? "code";
    const t = pctx.engine.t;
    const editable = view.editable;
    const nonce = pctx.getOptions().styleNonce;
    this.appliedNonce = nonce;
    const rootNode = view.dom.getRootNode();
    const root =
      rootNode instanceof Document || (typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot)
        ? rootNode
        : view.dom.ownerDocument;

    this.cm = new CMView({
      root,
      state: CMState.create({
        doc: node.textContent,
        extensions: [
          this.cspNonce.of(nonce ? CMView.cspNonce.of(nonce) : []),
          cmKeymap.of([...this.islandKeys(), ...(this.kind === "code" ? [indentWithTab] : []), ...defaultKeymap]),
          islandTheme,
          findHighlights,
          syntaxHighlighting(codeHighlighter),
          bracketMatching(),
          this.language.of(languageFor(node)),
          this.kind === "code" ? [] : CMView.lineWrapping,
          this.kind === "math" ? cmPlaceholder(t("math.placeholder")) : [],
          CMState.readOnly.of(!editable),
          CMView.editable.of(editable),
          CMView.contentAttributes.of({ dir: "ltr", "aria-label": this.label(), spellcheck: "false" }),
          CMView.updateListener.of((u) => this.forwardUpdate(u)),
        ],
      }),
    });

    this.header = h("div", { class: "rst-island-header", contenteditable: "false" });
    this.buildHeader();

    this.body = h("div", { class: "rst-island-editor" }, this.cm.dom);
    this.dom = h(
      "div",
      { class: `rst-island rst-island-${this.kind}`, "data-island": this.kind, dir: "ltr" },
      this.header,
      this.body,
    );
    this.dom.addEventListener("focusout", (event) => {
      if (this.preview && !this.dom.contains(event.relatedTarget as Node | null)) this.setEditing(this.hasCurrentMatch());
    });
    if (this.kind === "raw") this.dom.dataset.format = node.attrs.format;
    this.renderPreview();
    if (innerDecorations) this.syncFind(innerDecorations);
  }

  private hasCurrentMatch(): boolean {
    return this.found.some((r) => r.current);
  }

  private syncFind(source: DecorationSource) {
    const next = findRanges(source);
    const prev = this.found;
    if (next.length === prev.length && next.every((r, i) => r.from === prev[i]!.from && r.to === prev[i]!.to && r.current === prev[i]!.current)) return;
    const wasOpen = this.hasCurrentMatch();
    this.found = next;
    this.cm.dispatch({ effects: setFindRanges.of(next) });
    this.dom.toggleAttribute("data-find-match", next.length > 0);
    // A preview does not show the text that was found, so open its source while it is the current match.
    if (this.preview && wasOpen !== this.hasCurrentMatch()) {
      this.setEditing(!wasOpen || this.dom.matches(":focus-within"));
    }
  }

  private label(): string {
    const t = this.pctx.engine.t;
    switch (this.kind) {
      case "code":
        return t("cmd.codeBlock");
      case "math":
        return t("cmd.mathBlock");
      case "frontmatter":
        return t("cmd.frontmatter");
      default:
        return t(RAW_LABEL_KEY[this.node.attrs.format] ?? "island.markdown");
    }
  }

  private buildHeader() {
    const t = this.pctx.engine.t;
    if (this.kind === "code") {
      const listId = `rst-lang-${Math.random().toString(36).slice(2, 8)}`;
      const list = h("datalist", { id: listId }, ...COMMON_LANGUAGES.map((l) => h("option", { value: l })));
      this.langInput = h("input", {
        class: "rst-island-lang",
        type: "text",
        list: listId,
        value: this.node.attrs.lang,
        placeholder: t("code.language"),
        "aria-label": t("code.language"),
        spellcheck: "false",
        dir: "ltr",
        readonly: !this.view.editable,
      });
      this.langInput.addEventListener("change", () => this.setAttr("lang", this.langInput!.value.trim()));
      this.langInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          this.setAttr("lang", this.langInput!.value.trim());
          this.cm.focus();
        }
      });
      const copy = createCodeCopyButton(this.header.ownerDocument, () => this.cm.state.doc.toString(), t);
      copy.classList.add("rst-island-copy");
      this.header.append(this.langInput, list, copy);
    } else {
      this.badge = h("span", { class: "rst-island-badge" }, this.label());
      this.header.append(this.badge);
    }
  }

  private setAttr(name: string, value: unknown) {
    const pos = this.getPos();
    if (pos == null || this.node.attrs[name] === value || !this.view.editable) return;
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, name, value));
  }

  private isMermaid(): boolean {
    return this.kind === "code" && this.pctx.getOptions().features.mermaid && /^mermaid$/i.test(String(this.node.attrs.lang ?? "").trim());
  }

  private resolvedTheme(): "dark" | "light" {
    const { theme } = this.pctx.getOptions();
    if (theme !== "auto") return theme;
    const hostTheme = this.dom.closest<HTMLElement>("[data-theme]")?.dataset.theme;
    if (hostTheme === "dark" || hostTheme === "light") return hostTheme;
    return this.colorScheme?.matches ? "dark" : "light";
  }

  private cancelPreview() {
    clearTimeout(this.previewTimer);
    this.cancelRender?.();
    this.cancelRender = undefined;
  }

  private removePreview() {
    this.cancelPreview();
    this.colorScheme?.removeEventListener("change", this.renderPreview);
    this.colorScheme = undefined;
    this.preview?.remove();
    this.preview = null;
    this.setEditing(false);
  }

  private setEditing(editing: boolean) {
    const collapsed = !!this.preview && !editing;
    this.header.hidden = this.body.hidden = collapsed;
    this.dom.toggleAttribute("data-collapsed", collapsed);
    if (this.preview) {
      this.preview.tabIndex = collapsed && this.view.editable ? 0 : -1;
      this.preview.hidden = editing && (this.rawFallback || !this.node.textContent.trim());
    }
    if (!collapsed) this.cm.requestMeasure();
  }

  private focusEditor = () => {
    if (!this.view.editable) return;
    if (this.body.hidden) this.setEditing(true);
    this.cm.focus();
  };

  private createPreview(kind: string) {
    const preview = h("div", {
      class: `rst-island-preview rst-${kind}-preview`,
      "aria-live": "polite",
      contenteditable: "false",
    });
    this.preview = preview;
    this.dom.append(preview);
    if (this.view.editable) {
      preview.setAttribute("role", "button");
      preview.setAttribute("aria-label", `${this.pctx.engine.t("island.edit")} ${this.label()}`);
      preview.addEventListener("mousedown", (e) => e.preventDefault());
      preview.addEventListener("click", this.focusEditor);
      preview.addEventListener("focus", () => {
        if (!this.body.hidden) return;
        // Let the browser finish moving focus before handing it to the nested editor.
        queueMicrotask(() => {
          if (preview.matches(":focus")) this.focusEditor();
        });
      });
      preview.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.focusEditor();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          if (this.escape(e.key === "ArrowUp" ? -1 : 1, false)) e.preventDefault();
        }
      });
    }
    this.setEditing(this.dom.matches(":focus-within") || this.hasCurrentMatch());
    return preview;
  }

  private renderRaw(preview: HTMLElement, code: string) {
    const { features, locale, assets } = this.pctx.getOptions();
    const html = this.node.attrs.format === "html";
    // In MDX even ordinary HTML elements arrive as JSX. Unknown components stay literal.
    if (features.rawHtml && (html || (this.node.attrs.format === "jsx" && /^\s*<[a-z]/.test(code)))) {
      const content = renderToDom(code, {
        pipeline: this.pctx.engine.pipeline,
        locale,
        wrapper: false,
        mermaid: false,
        math: features.math,
        resolveUrl: assets?.resolvePreviewUrl,
      }, preview.ownerDocument);
      if (content.textContent?.trim() || content.querySelector("img, hr")) {
        this.rawFallback = false;
        preview.hidden = false;
        preview.replaceChildren(h("div", { class: "rst-html-content", dir: "auto", inert: true }, content));
        return;
      }
    }
    this.rawFallback = true;
    preview.hidden = !this.body.hidden;
    preview.replaceChildren(h("span", { class: "rst-island-badge" }, this.label()), h("pre", { dir: "ltr" }, code));
  }

  private renderPreview = () => {
    const mermaid = this.isMermaid();
    if (!mermaid && this.kind !== "math" && this.kind !== "raw") {
      if (this.preview) this.removePreview();
      return;
    }
    const preview = this.preview ?? this.createPreview(mermaid ? "mermaid" : this.kind);
    if (mermaid && !this.colorScheme && this.pctx.getOptions().theme === "auto") {
      this.colorScheme = this.dom.ownerDocument.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
      this.colorScheme?.addEventListener("change", this.renderPreview);
    }
    const code = this.node.textContent;
    const t = this.pctx.engine.t;
    this.cancelPreview();
    preview.hidden = !this.body.hidden && (this.rawFallback || !code.trim());
    if (!code.trim()) {
      preview.textContent = this.label();
      return;
    }
    if (this.kind === "raw") {
      if (this.body.hidden) this.renderRaw(preview, code);
      else this.previewTimer = setTimeout(() => this.renderRaw(preview, code), 160);
      return;
    }
    if (!mermaid) {
      renderTex(preview, code, true, t("math.error"));
      return;
    }
    this.previewTimer = setTimeout(() => {
      this.cancelRender = mountMermaidDiagram(preview, code, {
        theme: this.resolvedTheme(),
        mermaidStyle: this.pctx.getOptions().mermaidStyle,
        styleNonce: this.pctx.getOptions().styleNonce,
        errorMessage: t("mermaid.error"),
        loadingMessage: t("mermaid.loading"),
      });
    }, 180);
  };

  private forwardUpdate(update: ViewUpdate) {
    if (this.updating || !this.cm.hasFocus) return;
    if (!update.docChanged && !update.selectionSet && !update.focusChanged) return;
    let offset = islandPos(this.getPos) + 1;
    const { main } = update.state.selection;
    const selFrom = offset + main.from;
    const selTo = offset + main.to;
    const pmSel = this.view.state.selection;
    if (!update.docChanged && pmSel.from === selFrom && pmSel.to === selTo) return;
    const tr = this.view.state.tr;
    update.changes.iterChanges((fromA, toA, fromB, toB, text) => {
      if (text.length) tr.replaceWith(offset + fromA, offset + toA, this.view.state.schema.text(text.toString()));
      else tr.delete(offset + fromA, offset + toA);
      offset += toB - fromB - (toA - fromA);
    });
    tr.setSelection(TextSelection.create(tr.doc, selFrom, selTo));
    this.view.dispatch(tr);
  }

  setSelection(anchor: number, head: number) {
    this.updating = true;
    this.focusEditor();
    const len = this.cm.state.doc.length;
    this.cm.dispatch({ selection: { anchor: Math.min(anchor, len), head: Math.min(head, len) } });
    this.updating = false;
  }

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode");
    this.focusEditor();
  }

  deselectNode() {
    this.dom.classList.remove("ProseMirror-selectednode");
  }

  private islandKeys(): KeyBinding[] {
    const view = this.view;
    const pmCommand = (cmd: Command) => () => cmd(view.state, view.dispatch, view);
    return [
      { key: "ArrowUp", run: () => this.maybeEscape("line", -1) },
      { key: "ArrowLeft", run: () => this.maybeEscape("char", -1) },
      { key: "ArrowDown", run: () => this.maybeEscape("line", 1) },
      { key: "ArrowRight", run: () => this.maybeEscape("char", 1) },
      { key: "Backspace", run: () => this.backspaceAtStart() },
      { key: "Mod-Enter", run: () => this.exit() },
      { key: "Escape", run: () => this.exit(false) },
      { key: "Mod-z", run: pmCommand(historyCommand("undo", this.pctx)), preventDefault: true },
      { key: "Mod-Shift-z", run: pmCommand(historyCommand("redo", this.pctx)), preventDefault: true },
      { key: "Mod-y", run: pmCommand(historyCommand("redo", this.pctx)), preventDefault: true },
    ];
  }

  private exit(createAfter = true): boolean {
    const view = this.view;
    if (!createAfter && this.preview) {
      // Escape must not insert a paragraph just to leave a final display block.
      this.preview.hidden = false;
      this.preview.focus({ preventScroll: true });
      this.setEditing(false);
      return true;
    }
    if (createAfter && view.editable && exitCode(view.state, view.dispatch)) {
      view.focus();
      return true;
    }
    return this.escape(1, true);
  }

  private maybeEscape(unit: "line" | "char", dir: -1 | 1): boolean {
    const { state } = this.cm;
    let range: { from: number; to: number; empty?: boolean } = state.selection.main;
    if (!state.selection.main.empty) return false;
    if (unit === "line") range = state.doc.lineAt(state.selection.main.head);
    if (dir < 0 ? range.from > 0 : range.to < state.doc.length) return false;
    return this.escape(dir, unit === "line");
  }

  private escape(dir: -1 | 1, createParagraph: boolean): boolean {
    const view = this.view;
    const pos = islandPos(this.getPos);
    const target = pos + (dir < 0 ? 0 : this.node.nodeSize);
    let selection = Selection.near(view.state.doc.resolve(target), dir);
    let tr = view.state.tr;
    const trapped = selection.from > pos && selection.to < pos + this.node.nodeSize;
    if (trapped || (dir > 0 && selection.from < target)) {
      if (!createParagraph || !view.editable) return false;
      try {
        tr = tr.insert(target, N.paragraph.create());
      } catch {
        return false;
      }
      selection = Selection.near(tr.doc.resolve(target + 1), 1);
    }
    view.dispatch(tr.setSelection(selection).scrollIntoView());
    view.focus();
    return true;
  }

  private backspaceAtStart(): boolean {
    const { main } = this.cm.state.selection;
    if (!main.empty || main.head > 0) return false;
    const view = this.view;
    if (this.cm.state.doc.length === 0 && view.editable && this.kind !== "frontmatter") {
      const pos = islandPos(this.getPos);
      const paragraph = N.paragraph.create();
      const tr = view.state.tr.replaceWith(pos, pos + this.node.nodeSize, paragraph);
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
      view.focus();
      return true;
    }
    return this.escape(-1, false);
  }

  update(node: PMNode, _decorations: readonly Decoration[], innerDecorations: DecorationSource): boolean {
    if (node.type !== this.node.type) return false;
    const prev = this.node;
    this.node = node;
    const nonce = this.pctx.getOptions().styleNonce;
    if (nonce !== this.appliedNonce) {
      this.appliedNonce = nonce;
      this.cm.dispatch({ effects: this.cspNonce.reconfigure(nonce ? CMView.cspNonce.of(nonce) : []) });
    }
    if (prev.attrs.lang !== node.attrs.lang || prev.attrs.format !== node.attrs.format) {
      this.cm.dispatch({ effects: this.language.reconfigure(languageFor(node)) });
      if (this.langInput && !this.langInput.matches(":focus")) this.langInput.value = node.attrs.lang;
      if (this.badge) this.badge.textContent = this.label();
      if (this.kind === "raw") this.dom.dataset.format = node.attrs.format;
    }
    const newText = node.textContent;
    const needsPreview = this.kind === "math" || this.kind === "raw" || this.isMermaid();
    if (prev.content !== node.content || prev.attrs.format !== node.attrs.format || needsPreview !== !!this.preview) {
      this.renderPreview();
    }
    if (this.updating) return true;
    this.syncText(newText);
    this.syncFind(innerDecorations);
    return true;
  }

  private syncText(newText: string) {
    const curText = this.cm.state.doc.toString();
    if (newText !== curText) {
      let start = 0;
      let curEnd = curText.length;
      let newEnd = newText.length;
      while (start < curEnd && curText.charCodeAt(start) === newText.charCodeAt(start)) ++start;
      while (curEnd > start && newEnd > start && curText.charCodeAt(curEnd - 1) === newText.charCodeAt(newEnd - 1)) {
        curEnd--;
        newEnd--;
      }
      this.updating = true;
      this.cm.dispatch({ changes: { from: start, to: curEnd, insert: newText.slice(start, newEnd) } });
      this.updating = false;
    }
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy() {
    this.removePreview();
    this.cm.destroy();
  }

  /** Exposed for tests and integrations. */
  get codemirror(): CMView {
    return this.cm;
  }
}

function isIsland(node: PMNode | null | undefined): boolean {
  return !!node && node.type.name in ISLAND_KIND;
}

type ArrowDir = "left" | "right" | "up" | "down";

function arrowHandler(dir: ArrowDir): Command {
  return (state, dispatch, view) => {
    if (!view || !state.selection.empty || !view.endOfTextblock(dir)) return false;
    const $head = state.selection.$head;
    let side: -1 | 1 = dir === "left" || dir === "up" ? -1 : 1;
    if ((dir === "left" || dir === "right") && computedDir(view.domAtPos($head.pos).node) === "rtl") side = side < 0 ? 1 : -1;
    if ($head.depth === 0) return false;
    const next = Selection.near(state.doc.resolve(side > 0 ? $head.after() : $head.before()), side);
    if (!isIsland(next.$head.parent)) return false;
    dispatch?.(state.tr.setSelection(next).scrollIntoView());
    return true;
  };
}

/** PM-side arrow keys that enter islands (CM handles leaving them). */
export function islandArrowPlugin(): Plugin {
  return keymap({
    ArrowLeft: arrowHandler("left"),
    ArrowRight: arrowHandler("right"),
    ArrowUp: arrowHandler("up"),
    ArrowDown: arrowHandler("down"),
  });
}
