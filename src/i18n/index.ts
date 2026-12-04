import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { pt } from "./pt";

const resources = {
  en: { translation: en },
  pt: { translation: pt },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: "en",
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });
}

export { i18n, en, pt };
export default i18n;
