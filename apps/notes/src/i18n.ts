import { createContext, useContext } from "react";
import { en } from "./i18n/en";
import { fa } from "./i18n/fa";

export const translations = { en, fa };
export type Language = keyof typeof translations;
export const LanguageContext = createContext<Language>("en");

function translateFa(english: string) {
  return Object.hasOwn(fa.messages, english) ? fa.messages[english as keyof typeof en.messages] : english;
}

const identity = (english: string) => english;

export function useT(): (english: string) => string {
  return useContext(LanguageContext) === "fa" ? translateFa : identity;
}
