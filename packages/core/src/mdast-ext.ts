import type { BlockContent, Data, DefinitionContent, Parent } from "mdast";
import type {} from "mdast-util-math";
import type {} from "mdast-util-mdx";
import type {} from "mdast-util-gfm";
import type {} from "mdast-util-frontmatter";

export interface CalloutData extends Data {
  /** Kind as written in source when it differs from the lowercased `kind` (e.g. GitHub's `[!NOTE]`). */
  kindSource?: string;
}

/**
 * Obsidian-style callout: `> [!note] Title` blockquote.
 * Lifted out of `blockquote` by the pipeline so both engines and the renderer share one shape.
 */
export interface Callout extends Parent {
  type: "callout";
  /** Lowercased kind (`note`, `warning`, …). */
  kind: string;
  /**
   * Title exactly as written on the marker line (may contain inline Markdown);
   * serialized verbatim. Null when the marker line has no title.
   */
  title: string | null;
  /** `+` = foldable open, `-` = foldable closed, null = not foldable. */
  fold: "+" | "-" | null;
  children: Array<BlockContent | DefinitionContent>;
  data?: CalloutData;
}

declare module "mdast" {
  interface BlockContentMap {
    callout: Callout;
  }
  interface RootContentMap {
    callout: Callout;
  }
}
