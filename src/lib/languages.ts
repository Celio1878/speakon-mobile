export type SpeakOnLangCode = "en" | "es" | "zh" | "pt" | "de" | "it" | "fr";

export interface SpeakOnLanguageMeta {
  code: SpeakOnLangCode;
  tier: 1 | 2;
  labelEn: string;
  labelPt: string;
  nativeName: string;
}

export const SPEAKON_LANGUAGES: SpeakOnLanguageMeta[] = [
  { code: "en", tier: 1, labelEn: "English", labelPt: "Inglês", nativeName: "English" },
  { code: "es", tier: 1, labelEn: "Spanish", labelPt: "Espanhol", nativeName: "Español" },
  { code: "zh", tier: 1, labelEn: "Mandarin", labelPt: "Mandarim", nativeName: "普通话" },
  { code: "pt", tier: 2, labelEn: "Portuguese", labelPt: "Português", nativeName: "Português" },
  { code: "de", tier: 2, labelEn: "German", labelPt: "Alemão", nativeName: "Deutsch" },
  { code: "it", tier: 2, labelEn: "Italian", labelPt: "Italiano", nativeName: "Italiano" },
  { code: "fr", tier: 2, labelEn: "French", labelPt: "Francês", nativeName: "Français" },
];

export const TIER1_LANGUAGES = SPEAKON_LANGUAGES.filter((l) => l.tier === 1);
export const TIER2_LANGUAGES = SPEAKON_LANGUAGES.filter((l) => l.tier === 2);

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export type PinyinDisplayMode = "full" | "hanzi" | "pinyin";
