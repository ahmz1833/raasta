import licenseVazirCode from "vazir-code-font/LICENSE?url&no-inline";
import vazirCode from "vazir-code-font/dist/Vazir-Code.woff2?url&no-inline";
import iranSansRegular from "nullik-font/fonts/IRANSansX-Regular.woff2?url&no-inline";
import iranSansBold from "nullik-font/fonts/IRANSansX-Bold.woff2?url&no-inline";
import licenseInter from "@fontsource-variable/inter/LICENSE?url&no-inline";
import interLatinExtWghtNormal from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url&no-inline";
import interLatinWghtNormal from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url&no-inline";
import interLatinExtWghtItalic from "@fontsource-variable/inter/files/inter-latin-ext-wght-italic.woff2?url&no-inline";
import interLatinWghtItalic from "@fontsource-variable/inter/files/inter-latin-wght-italic.woff2?url&no-inline";
import licenseRoboto from "@fontsource-variable/roboto/LICENSE?url&no-inline";
import robotoLatinExtWghtNormal from "@fontsource-variable/roboto/files/roboto-latin-ext-wght-normal.woff2?url&no-inline";
import robotoLatinWghtNormal from "@fontsource-variable/roboto/files/roboto-latin-wght-normal.woff2?url&no-inline";
import robotoLatinExtWghtItalic from "@fontsource-variable/roboto/files/roboto-latin-ext-wght-italic.woff2?url&no-inline";
import robotoLatinWghtItalic from "@fontsource-variable/roboto/files/roboto-latin-wght-italic.woff2?url&no-inline";
import licenseOpenSans from "@fontsource-variable/open-sans/LICENSE?url&no-inline";
import openSansLatinExtWghtNormal from "@fontsource-variable/open-sans/files/open-sans-latin-ext-wght-normal.woff2?url&no-inline";
import openSansLatinWghtNormal from "@fontsource-variable/open-sans/files/open-sans-latin-wght-normal.woff2?url&no-inline";
import openSansLatinExtWghtItalic from "@fontsource-variable/open-sans/files/open-sans-latin-ext-wght-italic.woff2?url&no-inline";
import openSansLatinWghtItalic from "@fontsource-variable/open-sans/files/open-sans-latin-wght-italic.woff2?url&no-inline";
import licenseVazirmatn from "@fontsource-variable/vazirmatn/LICENSE?url&no-inline";
import vazirmatnArabicWghtNormal from "@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url&no-inline";
import licenseEstedad from "@fontsource-variable/estedad/LICENSE?url&no-inline";
import estedadArabicWghtNormal from "@fontsource-variable/estedad/files/estedad-arabic-wght-normal.woff2?url&no-inline";
import licenseParastoo from "@fontsource/parastoo/LICENSE?url&no-inline";
import parastooArabic400Normal from "@fontsource/parastoo/files/parastoo-arabic-400-normal.woff2?url&no-inline";
import parastooArabic700Normal from "@fontsource/parastoo/files/parastoo-arabic-700-normal.woff2?url&no-inline";
import licenseSourceSerif4 from "@fontsource-variable/source-serif-4/LICENSE?url&no-inline";
import sourceSerif4LatinExtWghtNormal from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-ext-wght-normal.woff2?url&no-inline";
import sourceSerif4LatinWghtNormal from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url&no-inline";
import sourceSerif4LatinExtWghtItalic from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-ext-wght-italic.woff2?url&no-inline";
import sourceSerif4LatinWghtItalic from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-italic.woff2?url&no-inline";
import licenseJetbrainsMono from "@fontsource-variable/jetbrains-mono/LICENSE?url&no-inline";
import jetbrainsMonoLatinExtWghtNormal from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2?url&no-inline";
import jetbrainsMonoLatinWghtNormal from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url&no-inline";
import jetbrainsMonoLatinExtWghtItalic from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-italic.woff2?url&no-inline";
import jetbrainsMonoLatinWghtItalic from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-italic.woff2?url&no-inline";
import licenseFiraCode from "@fontsource-variable/fira-code/LICENSE?url&no-inline";
import firaCodeLatinExtWghtNormal from "@fontsource-variable/fira-code/files/fira-code-latin-ext-wght-normal.woff2?url&no-inline";
import firaCodeLatinWghtNormal from "@fontsource-variable/fira-code/files/fira-code-latin-wght-normal.woff2?url&no-inline";
import licenseRecMonoCasual from "./fonts/Recursive-LICENSE.txt?url&no-inline";
import recRegular from "./fonts/RecMonoCasual-Regular-1.085.ttf?url&no-inline";
import recBold from "./fonts/RecMonoCasual-Bold-1.085.ttf?url&no-inline";
import recItalic from "./fonts/RecMonoCasual-Italic-1.085.ttf?url&no-inline";
import recBoldItalic from "./fonts/RecMonoCasual-BoldItalic-1.085.ttf?url&no-inline";

// Keep Persian shaping controls with the Persian faces when the Latin faces come first.
export const PERSIAN_RANGE = "U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200D";
export const LEGACY_LATIN_RANGE =
  "U+0000-00FF, U+0100-024F, U+0259, U+1E00-1EFF, U+2000-200B, U+200E-206F, U+20AC, U+2122, U+2190-21FF, U+2200-22FF";
const WITHOUT_JOINERS = "U+0000-200B, U+200E-10FFFF";

export const BUILT_IN_FONTS = {
  inter: {
    name: "Inter",
    license: licenseInter,
    faces: [
      { url: interLatinExtWghtNormal, weight: "100 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: interLatinWghtNormal, weight: "100 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: interLatinExtWghtItalic, weight: "100 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: interLatinWghtItalic, weight: "100 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  roboto: {
    name: "Roboto",
    license: licenseRoboto,
    faces: [
      { url: robotoLatinExtWghtNormal, weight: "100 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: robotoLatinWghtNormal, weight: "100 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: robotoLatinExtWghtItalic, weight: "100 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: robotoLatinWghtItalic, weight: "100 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  "open-sans": {
    name: "Open Sans",
    license: licenseOpenSans,
    faces: [
      { url: openSansLatinExtWghtNormal, weight: "300 800", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: openSansLatinWghtNormal, weight: "300 800", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: openSansLatinExtWghtItalic, weight: "300 800", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: openSansLatinWghtItalic, weight: "300 800", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  vazirmatn: {
    name: "Vazirmatn",
    license: licenseVazirmatn,
    faces: [{ url: vazirmatnArabicWghtNormal, weight: "100 900", style: "normal", unicodeRange: PERSIAN_RANGE }],
  },
  estedad: {
    name: "Estedad",
    license: licenseEstedad,
    faces: [{ url: estedadArabicWghtNormal, weight: "100 900", style: "normal", unicodeRange: PERSIAN_RANGE }],
  },
  iransansx: {
    name: "IRANSansX",
    license: "https://fontiran.com/fonts/iransans",
    faces: [
      { url: iranSansRegular, weight: "400", style: "normal", unicodeRange: PERSIAN_RANGE },
      { url: iranSansBold, weight: "700", style: "normal", unicodeRange: PERSIAN_RANGE },
    ],
  },
  parastoo: {
    name: "Parastoo",
    license: licenseParastoo,
    faces: [
      { url: parastooArabic400Normal, weight: "400", style: "normal", unicodeRange: PERSIAN_RANGE },
      { url: parastooArabic700Normal, weight: "700", style: "normal", unicodeRange: PERSIAN_RANGE },
    ],
  },
  "source-serif-4": {
    name: "Source Serif 4",
    license: licenseSourceSerif4,
    faces: [
      { url: sourceSerif4LatinExtWghtNormal, weight: "200 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: sourceSerif4LatinWghtNormal, weight: "200 900", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: sourceSerif4LatinExtWghtItalic, weight: "200 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: sourceSerif4LatinWghtItalic, weight: "200 900", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  "vazir-code": {
    name: "Vazir Code",
    license: licenseVazirCode,
    faces: [{ url: vazirCode, weight: "400", style: "normal", unicodeRange: "U+0000-10FFFF" }],
  },
  "jetbrains-mono": {
    name: "JetBrains Mono",
    license: licenseJetbrainsMono,
    faces: [
      { url: jetbrainsMonoLatinExtWghtNormal, weight: "100 800", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: jetbrainsMonoLatinWghtNormal, weight: "100 800", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: jetbrainsMonoLatinExtWghtItalic, weight: "100 800", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: jetbrainsMonoLatinWghtItalic, weight: "100 800", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  "fira-code": {
    name: "Fira Code",
    license: licenseFiraCode,
    faces: [
      { url: firaCodeLatinExtWghtNormal, weight: "300 700", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: firaCodeLatinWghtNormal, weight: "300 700", style: "normal", unicodeRange: WITHOUT_JOINERS },
    ],
  },
  "rec-mono-casual": {
    name: "Rec Mono Casual",
    license: licenseRecMonoCasual,
    faces: [
      { url: recRegular, weight: "400", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: recBold, weight: "700", style: "normal", unicodeRange: WITHOUT_JOINERS },
      { url: recItalic, weight: "400", style: "italic", unicodeRange: WITHOUT_JOINERS },
      { url: recBoldItalic, weight: "700", style: "italic", unicodeRange: WITHOUT_JOINERS },
    ],
  },
};

export type BuiltInFontId = keyof typeof BUILT_IN_FONTS;
