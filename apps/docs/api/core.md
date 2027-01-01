# Core

`@raasta/core` holds the parts that need no browser. `@raasta/editor` exports all of it too.

## Parsing

```ts
import { createPipeline } from "@raasta/core";

const pipeline = createPipeline({ format: "md" });
const { ok, tree, diagnostics } = pipeline.parse("# Title");
```

| Method                      | Description                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `parse(source)`             | `{ ok, tree, diagnostics }`. `tree` is an [mdast](https://github.com/syntax-tree/mdast) tree, or `null` if the source can't be read |
| `parseTree(source)`         | Only the tree, or `null`                                                                                                            |
| `validate(source)`          | Only the [problems](/api/editor#problems)                                                                                           |
| `serialize(tree, options?)` | Turn a tree back into source                                                                                                        |

`createPipeline` accepts `format`, `gfm`, `tables`, `taskLists`, `strikethrough`, `autolinks`, `math`, `frontmatter`, `callouts`, `mdx`, `rawHtml`, `allowEsm`, `allowExpressions`, `unknownComponents` and `registry`. The defaults are in `DEFAULT_PIPELINE_OPTIONS`. `serialize` accepts `bullet`, `emphasis`, `strong` and `fence` to choose the marker characters.

| Function                                       | Description                                   |
| ---------------------------------------------- | --------------------------------------------- |
| `serializeFragment(pipeline, nodes, options?)` | Source for part of a tree                     |
| `offsetToLineCol(source, offset)`              | Line and column of an offset                  |
| `LineIndex`                                    | The same for many offsets in one text         |
| `syntaxErrorDiagnostic(error, source)`         | Turn a parser error into a problem            |
| `diagnosticMessage(code, params?)`             | The English text of a problem                 |
| `isIntrinsicJsx(name)`                         | Whether a tag is HTML rather than a component |

## Persian text

```ts
import { countWords, normalizePersianText, ZWNJ } from "@raasta/core";

const clean = normalizePersianText(text, { digits: "persian" });
```

| Function                                                  | Description                                                                  |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `normalizePersianText(text, options?)`                    | Tidy plain text                                                              |
| `normalizeMarkdownSource(source, pipeline, options?)`     | Tidy only the prose of a document. Code, math, links and components are kept |
| `normalizeMdastText(tree, options?)`                      | The same on a tree, in place                                                 |
| `normalizePastedText(text, pipeline, options?, context?)` | What the editor does on paste                                                |
| `countWords(text)`                                        | Count words. A half-space does not split a word                              |

| Option              | Default  | Description                                                         |
| ------------------- | -------- | ------------------------------------------------------------------- |
| `arabicLetters`     | `true`   | Change Arabic ye and kaf to Persian                                 |
| `digits`            | `"keep"` | `"persian"` changes Arabic digits, and `"latin"` changes both kinds |
| `cleanZwnj`         | `true`   | Remove repeated and misplaced half-spaces                           |
| `removeKashida`     | `false`  | Remove stretching characters                                        |
| `stripBidiControls` | `true`   | Remove direction control characters. LRM and RLM are kept           |

`DEFAULT_PERSIAN_NORMALIZE` holds these defaults. `ZWNJ`, `ZWJ`, `LRM` and `RLM` are the characters, and `INVISIBLE_CHARS` and `INVISIBLE_RE` cover all the invisible ones.

## Direction

| Function                                                                                                        | Description                                              |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `detectDirection(text, …)`                                                                                      | Direction of a piece of text                             |
| `detectLineDirection`, `detectDocumentDirection`, `detectSourceLineDirections`                                  | The same for a Markdown line, a document, or every line  |
| `detectMajorityDirection`, `countStrongDirections`, `strongDirection`, `hasRtl`                                 | The measurements behind them                             |
| `resolveDirection`                                                                                              | Combine a fixed direction with the detected one          |
| `nextDirectionOverride`                                                                                         | The next step when the user changes direction            |
| `leadingDirMark`, `leadingDirMarkSpan`, `applyLeadingDirMark`, `stripLeadingDirMarks`, `applyLineDirectionMark` | Read and write the invisible mark that fixes a direction |
| `blockPrefixLength`, `stripBlockPrefix`                                                                         | Skip Markdown markers at the start of a line             |
| `findLtrIslands`                                                                                                | Find left-to-right parts, such as code                   |
| `findAttachedSymbols(text, base)`                                                                               | Find symbols that belong to a word of the other direction |
| `languageDirection(language, fallback)`                                                                         | Direction of a language                                  |

## Caret in mixed text

`buildVisualCaretStops` lists the places a caret can stop on a line, and `stepVisualCaret` and `stepVisualWord` move between them by character and by word. `stepVisualRowCaret` moves by character on a line that wraps. Pass `extend` to `stepVisualWord` when selecting, so that a word of the other direction is included once the caret has passed it. `resolveBidiRuns`, `findVisualCaretStopIndex`, `caretStopAt` and `paragraphEdgeStop` support them. Use these to build your own editor on the same rules.

## Settings

| Export                                                 | Description                                |
| ------------------------------------------------------ | ------------------------------------------ |
| `PRESETS`                                              | The built-in presets                       |
| `MERMAID_STYLES`                                       | Available diagram styles                   |
| `DEFAULT_FEATURES`, `DEFAULT_CHROME`, `DEFAULT_LAYOUT` | The defaults in [Options](/config/options) |
| `TOOLBAR_FULL`, `TOOLBAR_COMPACT`                      | The built-in toolbar lists                 |
| `resolveOptions(options)`                              | The full settings for some options         |
| `resolvePreset(preset)`                                | A preset and the ones it extends           |
| `pipelineOptionsFrom(settings)`                        | The parser options for those settings      |
| `COMMAND_KEYS`, `HEADING_KEY_PREFIX`, `MODE_KEYS`      | The default shortcuts                      |

## Interface text

`en` and `fa` are the message lists. `getMessages`, `createTranslator` and `localize` read them. `DEFAULT_LOCALE` is `"en"`, and `LOCALE_DIR` gives each language's direction.

## Components and links

| Export                                                                               | Description                                             |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `createComponentRegistry(components)`                                                | A lookup of [components](/integrate/components) by name |
| `readJsxProps`, `writeJsxAttributes`, `readAttributeExpression`, `jsxAttributeOrder` | Read and write component properties                     |
| `parseLiteral`, `formatLiteral`                                                      | Read and write plain data without running code          |
| `isSafeUrl(url, context?)`                                                           | Whether an address is safe to use                       |
| `openLinkSafely(href, hook, window)`                                                 | Open a link, unless it is unsafe                        |
| `URL_ATTRIBUTES`                                                                     | Attribute names that hold addresses                     |

## Find

`createFindMatcher(query)` returns the function that both modes use to [find text](/editor/writing#find-and-replace), or `null` for a broken pattern. `stepFindMatch` and `findMatchIndex` move through its results. The editor highlights up to `MAX_FIND_MATCHES`.

## Code colors

`@raasta/core/code` exports what the editor and renderer use to color code: `codeHighlighter`, `fenceName`, `highlightFence`, `fenceLanguage`, `FENCE_LANGUAGES`, `codeTokenCss` and `syntaxColor`.
