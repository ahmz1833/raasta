import { EditorState as CMState, Compartment, type Extension } from "@codemirror/state";
import { EditorView as CMView, keymap as cmKeymap, placeholder as cmPlaceholder, type ViewUpdate, type KeyBinding } from "@codemirror/view";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxHighlighting, bracketMatching } from "@codemirror/language";
import { classHighlighter } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { mountMermaidDiagram } from "@raasta/renderer";
import { exitCode } from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as PMNode } from "prosemirror-model";
import { Plugin, Selection, TextSelection, type Command } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";
import type { WysiwygPluginContext } from "../ux/contract.js";
import { N } from "../schema-types.js";
import { button, computedDir, h } from "./dom.js";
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

export const COMMON_LANGUAGES = [
  "js", "ts", "jsx", "tsx", "json", "html", "css", "md", "mdx", "bash", "sh", "python", "go", "rust", "java", "c",
  "cpp", "csharp", "php", "ruby", "sql", "yaml", "toml", "diff", "mermaid", "text",
];

function languageFor(node: PMNode): Extension {
  const kind = ISLAND_KIND[node.type.name];
  if (kind === "raw") {
    const f = node.attrs.format;
    if (f === "html") return html();
    if (f === "markdown") return markdown();
    return javascript({ jsx: true, typescript: true });
  }
  if (kind !== "code") return [];
  const lang = String(node.attrs.lang || "").toLowerCase();
  switch (lang) {
    case "js":
    case "javascript":
    case "mjs":
    case "cjs":
    case "json":
    case "json5":
      return javascript();
    case "jsx":
      return javascript({ jsx: true });
    case "ts":
    case "typescript":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ jsx: true, typescript: true });
    case "html":
    case "htm":
    case "xml":
    case "svg":
    case "vue":
      return html();
    case "md":
    case "markdown":
    case "mdx":
      return markdown();
    default:
      return [];
  }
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
  private preview: HTMLElement | null = null;
  private previewTimer?: ReturnType<typeof setTimeout>;
  private cancelRender?: () => void;
  private colorScheme?: MediaQueryList;
  private langInput: HTMLInputElement | null = null;
  private badge: HTMLElement | null = null;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private pctx: WysiwygPluginContext,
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
          syntaxHighlighting(classHighlighter),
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

    const body = h("div", { class: "rst-island-editor" }, this.cm.dom);
    this.dom = h(
      "div",
      { class: `rst-island rst-island-${this.kind}`, "data-island": this.kind, dir: "ltr" },
      this.header,
      body,
    );
    if (this.kind === "raw") this.dom.dataset.format = node.attrs.format;
    this.renderPreview();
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
      const copy = button(t("code.copy"), { class: "rst-island-copy", "data-action": "copy" });
      copy.addEventListener("click", () => {
        void navigator.clipboard?.writeText(this.cm.state.doc.toString()).then(() => {
          copy.textContent = t("code.copied");
          setTimeout(() => (copy.textContent = t("code.copy")), 1500);
        });
      });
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
  }

  private renderPreview = () => {
    const mermaid = this.isMermaid();
    if (!mermaid && this.kind !== "math") {
      if (this.preview) this.removePreview();
      return;
    }
    if (!this.preview) {
      const kind = mermaid ? "mermaid" : "math";
      this.preview = h("div", { class: `rst-island-preview rst-${kind}-preview`, "aria-live": "polite", contenteditable: "false" });
      this.preview.addEventListener("mousedown", (e) => e.preventDefault());
      this.preview.addEventListener("click", () => this.cm.focus());
      this.dom.append(this.preview);
      if (mermaid && this.pctx.getOptions().theme === "auto") {
        this.colorScheme = this.dom.ownerDocument.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
        this.colorScheme?.addEventListener("change", this.renderPreview);
      }
    }
    const preview = this.preview;
    const code = this.node.textContent;
    preview.hidden = !code.trim();
    const t = this.pctx.engine.t;
    if (!mermaid) {
      renderTex(preview, code, true, t("math.error"));
      return;
    }
    this.cancelPreview();
    this.previewTimer = setTimeout(() => {
      this.cancelRender = mountMermaidDiagram(preview, code, {
        theme: this.resolvedTheme(),
        styleNonce: this.pctx.getOptions().styleNonce,
        errorMessage: t("mermaid.error"),
        loadingMessage: t("mermaid.loading"),
      });
    }, 180);
  };

  private forwardUpdate(update: ViewUpdate) {
    if (this.updating || !this.cm.hasFocus) return;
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
    this.cm.focus();
    this.updating = true;
    const len = this.cm.state.doc.length;
    this.cm.dispatch({ selection: { anchor: Math.min(anchor, len), head: Math.min(head, len) } });
    this.updating = false;
  }

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode");
    this.cm.focus();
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
      { key: "Mod-z", run: pmCommand(undo), preventDefault: true },
      { key: "Mod-Shift-z", run: pmCommand(redo), preventDefault: true },
      { key: "Mod-y", run: pmCommand(redo), preventDefault: true },
    ];
  }

  private exit(createAfter = true): boolean {
    const view = this.view;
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

  update(node: PMNode): boolean {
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
      if (this.langInput && document.activeElement !== this.langInput) this.langInput.value = node.attrs.lang;
      if (this.badge) this.badge.textContent = this.label();
      if (this.kind === "raw") this.dom.dataset.format = node.attrs.format;
    }
    const newText = node.textContent;
    const needsPreview = this.kind === "math" || this.isMermaid();
    if (prev.content !== node.content || needsPreview !== !!this.preview) {
      this.renderPreview();
    }
    if (this.updating) return true;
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
    return true;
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
