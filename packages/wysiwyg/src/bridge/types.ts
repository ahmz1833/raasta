import type { Node as PMNode } from "prosemirror-model";
import type { ComponentRegistry, MdxPipeline } from "@raasta/core";

/**
 * Original-source bookkeeping produced by `mdastToDoc`. Top-level PM nodes are
 * immutable and structurally shared, so identity in this map means "untouched
 * since parse" and lets `docToMarkdown` emit the original bytes.
 */
export interface SourceMap {
  source: string;
  /** Top-level node → [start, end) offsets in `source`. */
  ranges: WeakMap<PMNode, { start: number; end: number; index: number }>;
}

export interface BridgeOptions {
  pipeline: MdxPipeline;
  registry: ComponentRegistry;
}

export interface SourceRange {
  start: number;
  end: number;
  index: number;
}

/** Extra bookkeeping kept on source maps created by `mdastToDoc` (structurally a `SourceMap`). */
export interface BridgeSourceMap extends SourceMap {
  /** Original top-level nodes by index, for structural re-matching after undo. */
  originals: PMNode[];
  entries: Array<SourceRange & { type: string }>;
  /** Lazily computed offsets of line starts in `source`. */
  lineStarts?: number[];
}

export function isBridgeSourceMap(map: SourceMap | undefined): map is BridgeSourceMap {
  return !!map && Array.isArray((map as Partial<BridgeSourceMap>).originals);
}

/** Loose mdast node shape: the bridge handles extension nodes (MDX, math, callout) uniformly. */
export interface MNode {
  type: string;
  children?: MNode[];
  value?: string;
  position?: { start: { line: number; column: number; offset?: number }; end: { line: number; column: number; offset?: number } };
  [key: string]: unknown;
}
