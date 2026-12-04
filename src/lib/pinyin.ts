export type MandarinTone = 0 | 1 | 2 | 3 | 4;

export interface PinyinToken {
  text: string;
  tone: MandarinTone;
}

const TONE_MARKS: Record<string, MandarinTone> = {
  ā: 1,
  ē: 1,
  ī: 1,
  ō: 1,
  ū: 1,
  ǖ: 1,
  Ā: 1,
  Ē: 1,
  Ī: 1,
  Ō: 1,
  Ū: 1,
  Ǖ: 1,
  á: 2,
  é: 2,
  í: 2,
  ó: 2,
  ú: 2,
  ǘ: 2,
  Á: 2,
  É: 2,
  Í: 2,
  Ó: 2,
  Ú: 2,
  Ǘ: 2,
  ǎ: 3,
  ě: 3,
  ǐ: 3,
  ǒ: 3,
  ǔ: 3,
  ǚ: 3,
  Ǎ: 3,
  Ě: 3,
  Ǐ: 3,
  Ǒ: 3,
  Ǔ: 3,
  Ǚ: 3,
  à: 4,
  è: 4,
  ì: 4,
  ò: 4,
  ù: 4,
  ǜ: 4,
  À: 4,
  È: 4,
  Ì: 4,
  Ò: 4,
  Ù: 4,
  Ǜ: 4,
};

export const TONE_HEX_COLORS: Record<MandarinTone, string> = {
  1: "#FB7185",
  2: "#FCD34D",
  3: "#34D399",
  4: "#38BDF8",
  0: "#CBD5E1",
};

export function detectMandarinTone(syllable: string): MandarinTone {
  for (const ch of syllable) {
    const tone = TONE_MARKS[ch];
    if (tone) return tone;
  }
  const numMatch = syllable.match(/([1-5])$/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 1 && n <= 4) return n as MandarinTone;
  }
  return 0;
}

export function parsePinyinSyllables(pinyin: string): PinyinToken[] {
  if (!pinyin) return [];
  const parts = pinyin.split(/(\s+)/);
  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      tone: /^\s+$/.test(part) ? 0 : detectMandarinTone(part),
    }));
}
