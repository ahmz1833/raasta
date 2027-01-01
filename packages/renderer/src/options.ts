import {
  createComponentRegistry,
  createPipeline,
  DEFAULT_LOCALE,
  getMessages,
  languageDirection,
  type AssetAdapter,
  type ComponentRegistry,
  type Locale,
  type MdxComponentSpec,
  type MdxPipeline,
  type Messages,
  type MermaidStyle,
  type PipelineOptions,
  type TextDirection,
} from "@raasta/core";
import type { Schema } from "hast-util-sanitize";
import { extendSchema } from "./sanitize.js";

export interface RenderOptions {
  /** Parsing options (ignored when a pre-built `pipeline` is given). */
  pipeline?: MdxPipeline | Partial<PipelineOptions>;
  components?: ComponentRegistry | MdxComponentSpec[];
  /** Base direction for blocks with no strong characters. */
  dir?: TextDirection;
  locale?: Locale;
  contentLanguage?: string;
  /** Add `data-source-line` / `data-source-end-line` to block elements (scroll sync). */
  sourceLines?: boolean;
  /** Justify prose paragraphs. Defaults to false. */
  justifyParagraphs?: boolean;
  /** Render KaTeX (math nodes stay as escaped TeX when false). */
  math?: boolean;
  /** Render fenced `mermaid` code blocks as live diagrams in DOM/preview. Default true. */
  mermaid?: boolean;
  /** Diagram style, with light and dark variants selected by theme. */
  mermaidStyle?: MermaidStyle;
  /** Raw HTML passes the allowlist sanitizer; when false it is dropped/escaped. */
  rawHtml?: boolean;
  /** Diagram/preview color theme (`"light"` or `"dark"`). Default `"light"`. */
  theme?: "light" | "dark";
  /** Optional CSP nonce forwarded to Mermaid `<style>` elements. */
  styleNonce?: string;
  /** Rewrite asset URLs for display. Sync only for `renderToHtml`. */
  resolveUrl?: AssetAdapter["resolvePreviewUrl"];
  /** Extend the sanitizer allowlist (hast-util-sanitize schema shape). */
  sanitize?: Record<string, unknown>;
  /** Wrap output in `<div class="rst-content" dir=…>`. Default true. */
  wrapper?: boolean;
  /**
   * Additive (Track D): `editor` marks unknown components with a visible frame and shows
   * ESM / expressions / disallowed HTML as muted code chips; `render` (default) drops them.
   */
  target?: "render" | "editor";
  /**
   * Additive: `md` parses plain Markdown (no JSX/expressions; raw HTML goes through the sanitizer
   * when `rawHtml`). Ignored when a pre-built `pipeline` is given. Default `mdx`.
   */
  format?: "mdx" | "md";
}

export interface RenderContext {
  pipeline: MdxPipeline;
  fallbackPipeline: () => MdxPipeline;
  registry: ComponentRegistry;
  dir: TextDirection;
  locale: Locale;
  lang: string | undefined;
  messages: Messages;
  sourceLines: boolean;
  justifyParagraphs: boolean;
  math: boolean;
  mermaid: boolean;
  mermaidStyle: MermaidStyle;
  rawHtml: boolean;
  callouts: boolean;
  theme: "light" | "dark";
  codeScheme: RenderOptions["theme"];
  styleNonce: string | undefined;
  resolveUrl: RenderOptions["resolveUrl"];
  schema: Schema;
  wrapper: boolean;
  target: "render" | "editor";
}

function isPipeline(p: RenderOptions["pipeline"]): p is MdxPipeline {
  return !!p && typeof (p as MdxPipeline).parse === "function";
}

function toRegistry(c: RenderOptions["components"]): ComponentRegistry {
  if (!c) return createComponentRegistry();
  return Array.isArray(c) ? createComponentRegistry(c) : c;
}

export function resolveRenderContext(options: RenderOptions = {}): RenderContext {
  const registry = toRegistry(options.components);
  const pipeline = isPipeline(options.pipeline)
    ? options.pipeline
    : createPipeline({
        ...options.pipeline,
        ...(options.format ? { mdx: options.format === "mdx", format: options.format } : {}),
        registry,
      } as Partial<PipelineOptions>);
  let fallback: MdxPipeline | undefined;
  const locale = options.locale ?? DEFAULT_LOCALE;
  return {
    pipeline,
    // Broken MDX still previews: re-parse as plain GFM so the user sees their text.
    fallbackPipeline: () => (fallback ??= createPipeline({ ...pipeline.options, mdx: false, registry })),
    registry,
    dir: options.dir ?? languageDirection(options.contentLanguage || locale, locale),
    locale,
    lang: options.contentLanguage || options.locale,
    messages: getMessages(locale),
    sourceLines: options.sourceLines ?? false,
    justifyParagraphs: options.justifyParagraphs ?? false,
    math: options.math ?? pipeline.options.math ?? true,
    mermaid: options.mermaid ?? true,
    mermaidStyle: options.mermaidStyle ?? "default",
    rawHtml: options.rawHtml ?? pipeline.options.rawHtml ?? true,
    callouts: pipeline.options.callouts ?? true,
    theme: options.theme === "dark" ? "dark" : "light",
    codeScheme: options.theme,
    styleNonce: options.styleNonce,
    resolveUrl: options.resolveUrl,
    schema: extendSchema(options.sanitize),
    wrapper: options.wrapper ?? true,
    target: options.target ?? "render",
  };
}
