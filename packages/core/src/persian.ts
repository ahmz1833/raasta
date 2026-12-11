export const ZWNJ = "‌";
export const ZWJ = "‍";
export const LRM = "‎";
export const RLM = "‏";

/** Characters made visible by "show invisibles". */
export const INVISIBLE_CHARS: Record<string, string> = {
  "‌": "zwnj",
  "‍": "zwj",
  "‎": "lrm",
  "‏": "rlm",
  "؜": "alm",
  " ": "nbsp",
  "‪": "lre",
  "‫": "rle",
  "‬": "pdf",
  "‭": "lro",
  "‮": "rlo",
  "⁦": "lri",
  "⁧": "rli",
  "⁨": "fsi",
  "⁩": "pdi",
};

export const INVISIBLE_RE = /[‌‍‎‏؜ ‪-‮⁦-⁩]/g;

export interface PersianNormalizeOptions {
  /** ي/ى → ی and ك → ک. */
  arabicLetters?: boolean;
  digits?: "keep" | "persian" | "latin";
  /** Collapse repeated ZWNJ and drop ZWNJ that touches whitespace (common after copy from Word). */
  cleanZwnj?: boolean;
  /** Remove tatweel (ـ) used for justification. */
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

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Plain-text normalization. Callers must only pass prose; see `normalizeMarkdownSource` for markup. */
export function normalizePersianText(text: string, options: PersianNormalizeOptions = {}): string {
  const o = { ...DEFAULT_PERSIAN_NORMALIZE, ...options };
  let out = text;
  if (o.arabicLetters) out = out.replace(/[يى]/g, "ی").replace(/ك/g, "ک");
  if (o.digits === "persian") {
    out = out.replace(/[٠-٩]/g, (d) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(d)]!);
  } else if (o.digits === "latin") {
    out = out.replace(/[٠-٩۰-۹]/g, (d) => {
      const i = ARABIC_DIGITS.indexOf(d);
      return String(i >= 0 ? i : PERSIAN_DIGITS.indexOf(d));
    });
  }
  if (o.removeKashida) out = out.replace(/ـ+/g, "");
  if (o.stripBidiControls) out = out.replace(/[‪-‮⁦-⁩]/g, "");
  if (o.cleanZwnj) {
    out = out
      .replace(/‌{2,}/g, ZWNJ)
      .replace(/[ \t]+‌|‌[ \t]+/g, " ")
      .replace(/^‌+|‌+$/gm, "");
  }
  return out;
}

/** Count words the way Persian writers expect: ZWNJ joins parts of one word. */
export function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}‌‍'’_-]+/gu);
  return m ? m.filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}
