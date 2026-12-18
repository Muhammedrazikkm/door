import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "./en/translation.json";
import ml from "./ml/translation.json";
import hi from "./hi/translation.json";
import ar from "./ar/translation.json";
import type { AppLanguage } from "@/types/database";

export function applyDocumentDirection(lang: string): void {
  const isRtl = lang === "ar";
  document.documentElement.dir = isRtl ? "rtl" : "ltr";
  document.documentElement.lang = lang;
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ml: { translation: ml },
      hi: { translation: hi },
      ar: { translation: ar },
    },
    fallbackLng: "en",
    supportedLngs: ["en", "ml", "hi", "ar"],
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: "nestdoor_lang",
      caches: ["localStorage"],
    },
  });

i18n.on("languageChanged", (lng) => {
  applyDocumentDirection(lng);
});

applyDocumentDirection(i18n.language || "en");

export async function changeAppLanguage(lang: AppLanguage): Promise<void> {
  await i18n.changeLanguage(lang);
  applyDocumentDirection(lang);
}

export default i18n;
