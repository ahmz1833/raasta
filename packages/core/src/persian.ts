export const ZWNJ = "\u200c";
export const ZWJ = "\u200d";
export const LRM = "\u200e";
export const RLM = "\u200f";

/** Characters made visible by "show invisibles". */
export const INVISIBLE_CHARS: Record<string, string> = {
  "\u200c": "zwnj",
  "\u200d": "zwj",
  "\u200e": "lrm",
  "\u200f": "rlm",
  "\u061c": "alm",
  "\u00a0": "nbsp",
  "\u202a": "lre",
  "\u202b": "rle",
  "\u202c": "pdf",
  "\u202d": "lro",
  "\u202e": "rlo",
  "\u2066": "lri",
  "\u2067": "rli",
  "\u2068": "fsi",
  "\u2069": "pdi",
};

export const INVISIBLE_RE = /[\u200c\u200d\u200e\u200f\u061c\u00a0\u202a-\u202e\u2066-\u2069]/g;

export interface PersianNormalizeOptions {
  /** Convert Arabic yeh, alef maksura and kaf to their Persian forms. */
  arabicLetters?: boolean;
  digits?: "keep" | "persian" | "latin";
  /** Collapse repeated ZWNJ and drop ZWNJ that touches whitespace (common after copy from Word). */
  cleanZwnj?: boolean;
  /** Remove tatweel used for justification. */
  removeKashida?: boolean;
  /** Strip bidi embedding/override controls (LRE…PDI) that leak in from other apps. */
  stripBidiControls?: boolean;
}

export const DEFAULT_PERSIAN_NORMALIZE: Required<PersianNormalizeOptions> = {
  arabicLetters: true,
  digits: "keep",
  cleanZwnj: true,
  removeKashida: false,
  stripBidiControls: true,
};

const PERSIAN_DIGITS = "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9";
const ARABIC_DIGITS = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";

/** Plain-text normalization. Callers must only pass prose; see `normalizeMarkdownSource` for markup. */
export function normalizePersianText(text: string, options: PersianNormalizeOptions = {}): string {
  const o = { ...DEFAULT_PERSIAN_NORMALIZE, ...options };
  let out = text;
  if (o.arabicLetters) out = out.replace(/[\u064a\u0649]/g, "\u06cc").replace(/\u0643/g, "\u06a9");
  if (o.digits === "persian") {
    out = out.replace(/[\u0660-\u0669]/g, (d) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(d)]!);
  } else if (o.digits === "latin") {
    out = out.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => {
      const i = ARABIC_DIGITS.indexOf(d);
      return String(i >= 0 ? i : PERSIAN_DIGITS.indexOf(d));
    });
  }
  if (o.removeKashida) out = out.replace(/\u0640+/g, "");
  if (o.stripBidiControls) out = out.replace(/[\u202a-\u202e\u2066-\u2069]/g, "");
  if (o.cleanZwnj) {
    out = out
      .replace(/\u200c{2,}/g, ZWNJ)
      .replace(/[ \t]+\u200c|\u200c[ \t]+/g, " ")
      .replace(/^\u200c+|\u200c+$/gm, "");
  }
  return out;
}

/** Count words the way Persian writers expect: ZWNJ joins parts of one word. */
export function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}\u200c\u200d'’_-]+/gu);
  return m ? m.filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}
