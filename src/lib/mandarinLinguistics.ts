import { pinyin } from "pinyin-pro";

export type MandarinTone = 0 | 1 | 2 | 3 | 4;

export interface SandhiSyllable {
  char: string;
  citation: string;
  spoken: string;
  citationTone: MandarinTone;
  spokenTone: MandarinTone;
  sandhiRule: "none" | "bu_tone4_to_2" | "yi_tone4_to_2" | "yi_tone123_to_4" | "third_tone_sandhi";
}

export interface SandhiAnalysisResult {
  citationPinyin: string;
  spokenPinyin: string;
  syllables: SandhiSyllable[];
  hasSandhi: boolean;
}

export interface IdsTreeNode {
  symbol: string;
  operator?: string;
  label?: string;
  children: IdsTreeNode[];
}

export interface SegmentedMandarinToken {
  text: string;
  pinyin: string;
  isCjk: boolean;
  isKnown: boolean;
}

export interface CoverageMetrics {
  total_cjk_tokens: number;
  known_tokens: number;
  unknown_tokens: number;
  vocab_coverage_pct: number;
  out_of_level_ratio: number;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

const TONE_MARKS: Record<string, [string, MandarinTone]> = {
  ā: ["a", 1],
  á: ["a", 2],
  ǎ: ["a", 3],
  à: ["a", 4],
  ē: ["e", 1],
  é: ["e", 2],
  ě: ["e", 3],
  è: ["e", 4],
  ī: ["i", 1],
  í: ["i", 2],
  ǐ: ["i", 3],
  ì: ["i", 4],
  ō: ["o", 1],
  ó: ["o", 2],
  ǒ: ["o", 3],
  ò: ["o", 4],
  ū: ["u", 1],
  ú: ["u", 2],
  ǔ: ["u", 3],
  ù: ["u", 4],
  ǖ: ["ü", 1],
  ǘ: ["ü", 2],
  ǚ: ["ü", 3],
  ǜ: ["ü", 4],
};

const BASE_TO_TONE: Record<string, [string, string, string, string]> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

const IDS_ARITY: Record<string, { arity: 2 | 3; label: string }> = {
  "⿰": { arity: 2, label: "Left-Right" },
  "⿱": { arity: 2, label: "Top-Bottom" },
  "⿲": { arity: 3, label: "Left-Mid-Right" },
  "⿳": { arity: 3, label: "Top-Mid-Bottom" },
  "⿴": { arity: 2, label: "Full Surround" },
  "⿵": { arity: 2, label: "Surround Above" },
  "⿶": { arity: 2, label: "Surround Below" },
  "⿷": { arity: 2, label: "Surround Left" },
  "⿸": { arity: 2, label: "Top-Left" },
  "⿹": { arity: 2, label: "Top-Right" },
  "⿺": { arity: 2, label: "Bottom-Left" },
  "⿻": { arity: 2, label: "Overlaid" },
};

/**
 * Extracts the Mandarin tone number (1-4, or 0 for neutral) from a single Pinyin syllable.
 */
export function extractToneNumber(syllable: string): MandarinTone {
  for (const ch of syllable) {
    const match = TONE_MARKS[ch];
    if (match) {
      return match[1];
    }
  }
  const trailingDigit = syllable.match(/([1-5])$/);
  if (trailingDigit) {
    const num = Number(trailingDigit[1]);
    return num >= 1 && num <= 4 ? (num as MandarinTone) : 0;
  }
  return 0;
}

/**
 * Strips any existing tone diacritic from a syllable and applies targetTone (1-4).
 */
export function reToneSyllable(syllable: string, targetTone: 1 | 2 | 3 | 4): string {
  const plain = Array.from(syllable)
    .map((ch) => TONE_MARKS[ch]?.[0] ?? ch)
    .join("")
    .replace(/[1-5]$/, "");

  const lower = plain.toLowerCase();
  let vowelIdx = lower.indexOf("a");
  if (vowelIdx === -1) vowelIdx = lower.indexOf("o");
  if (vowelIdx === -1) vowelIdx = lower.indexOf("e");
  if (vowelIdx === -1) {
    const iuIdx = lower.indexOf("iu");
    const uiIdx = lower.indexOf("ui");
    if (iuIdx !== -1) {
      vowelIdx = iuIdx + 1;
    } else if (uiIdx !== -1) {
      vowelIdx = uiIdx + 1;
    } else {
      for (let i = 0; i < lower.length; i += 1) {
        if (lower[i] in BASE_TO_TONE) {
          vowelIdx = i;
          break;
        }
      }
    }
  }

  if (vowelIdx === -1) {
    return plain;
  }

  const baseChar = lower[vowelIdx];
  const replacements = BASE_TO_TONE[baseChar];
  if (!replacements) {
    return plain;
  }

  const replacement = replacements[targetTone - 1];
  return plain.slice(0, vowelIdx) + replacement + plain.slice(vowelIdx + 1);
}

/**
 * Computes per-character citation Pinyin and deterministic spoken tone sandhi
 * for 不, 一, and consecutive 3rd tones across a Mandarin string.
 */
export function applyToneSandhi(text: string): SandhiAnalysisResult {
  const chars = Array.from(text).filter((ch) => CJK_CHAR_RE.test(ch));
  if (chars.length === 0) {
    return { citationPinyin: "", spokenPinyin: "", syllables: [], hasSandhi: false };
  }

  // Per-character lookup ensures phrase-level defaults don't hide citation tones of 不 and 一.
  const syllables: SandhiSyllable[] = chars.map((ch) => {
    let citation = pinyin(ch, { toneType: "symbol", type: "array" })[0] ?? ch;
    if (ch === "不") citation = "bù";
    if (ch === "一") citation = "yī";
    const tone = extractToneNumber(citation);
    return {
      char: ch,
      citation,
      spoken: citation,
      citationTone: tone,
      spokenTone: tone,
      sandhiRule: "none",
    };
  });

  // 1. 不 (bu) before a 4th-tone syllable shifts to 2nd tone (bú).
  for (let i = 0; i < syllables.length - 1; i += 1) {
    const curr = syllables[i];
    const next = syllables[i + 1];
    if (curr.char === "不" && next.citationTone === 4) {
      curr.spoken = reToneSyllable(curr.citation, 2);
      curr.spokenTone = 2;
      curr.sandhiRule = "bu_tone4_to_2";
    }
  }

  // 2. 一 (yi) shifts to 2nd tone before 4th tone, and 4th tone before 1st/2nd/3rd tone,
  // except ordinal counting after 第 or when standing alone at the end of a phrase.
  for (let i = 0; i < syllables.length - 1; i += 1) {
    const curr = syllables[i];
    const prev = i > 0 ? syllables[i - 1] : null;
    const next = syllables[i + 1];
    if (curr.char !== "一" || prev?.char === "第") {
      continue;
    }
    if (next.citationTone === 4) {
      curr.spoken = reToneSyllable(curr.citation, 2);
      curr.spokenTone = 2;
      curr.sandhiRule = "yi_tone4_to_2";
    } else if (next.citationTone === 1 || next.citationTone === 2 || next.citationTone === 3) {
      curr.spoken = reToneSyllable(curr.citation, 4);
      curr.spokenTone = 4;
      curr.sandhiRule = "yi_tone123_to_4";
    }
  }

  // 3. Consecutive 3rd tones: every 3rd tone except the last in a run rises to 2nd tone.
  let runStart = -1;
  for (let i = 0; i <= syllables.length; i += 1) {
    const isThird = i < syllables.length && syllables[i].spokenTone === 3;
    if (isThird && runStart === -1) {
      runStart = i;
    } else if (!isThird && runStart !== -1) {
      const runEnd = i - 1;
      for (let j = runStart; j < runEnd; j += 1) {
        syllables[j].spoken = reToneSyllable(syllables[j].spoken, 2);
        syllables[j].spokenTone = 2;
        syllables[j].sandhiRule = "third_tone_sandhi";
      }
      runStart = -1;
    }
  }

  const citationPinyin = syllables.map((s) => s.citation).join(" ");
  const spokenPinyin = syllables.map((s) => s.spoken).join(" ");
  const hasSandhi = syllables.some((s) => s.sandhiRule !== "none");

  return { citationPinyin, spokenPinyin, syllables, hasSandhi };
}

/**
 * Parses a Unicode Ideographic Description Sequence (IDS) decomposition string into a tree.
 */
export function parseIdsTree(decomposition: string): IdsTreeNode | null {
  const chars = Array.from(decomposition.trim());
  if (chars.length === 0) {
    return null;
  }

  let cursor = 0;
  function parseNext(): IdsTreeNode {
    if (cursor >= chars.length) {
      return { symbol: "？", children: [] };
    }
    const ch = chars[cursor];
    cursor += 1;
    const spec = IDS_ARITY[ch];
    if (!spec) {
      return { symbol: ch, children: [] };
    }
    const children: IdsTreeNode[] = [];
    for (let i = 0; i < spec.arity; i += 1) {
      children.push(parseNext());
    }
    return {
      symbol: ch,
      operator: ch,
      label: spec.label,
      children,
    };
  }

  return parseNext();
}

/**
 * Offline Mandarin word segmenter using Intl.Segmenter when available, falling back
 * to contiguous CJK character runs, annotated with Pinyin and known-vocabulary membership.
 */
export function segmentMandarinOffline(
  text: string,
  knownVocab: Set<string> = new Set(),
): SegmentedMandarinToken[] {
  const clean = text.trim();
  if (!clean) {
    return [];
  }

  const rawChunks: string[] = [];
  const IntlWithSegmenter = Intl as typeof Intl & {
    Segmenter?: new (
      locale: string,
      options: { granularity: "word" | "grapheme" | "sentence" },
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  };

  if (typeof IntlWithSegmenter.Segmenter === "function") {
    const segmenter = new IntlWithSegmenter.Segmenter("zh", { granularity: "word" });
    for (const part of segmenter.segment(clean)) {
      if (part.segment) {
        rawChunks.push(part.segment);
      }
    }
  } else {
    const matches = clean.match(/[\u4e00-\u9fff]+|[^\u4e00-\u9fff]+/g) ?? [clean];
    rawChunks.push(...matches);
  }

  return rawChunks.map((chunk) => {
    const isCjk = CJK_CHAR_RE.test(chunk);
    const tokenPinyin = isCjk ? applyToneSandhi(chunk).spokenPinyin : "";
    const chars = Array.from(chunk).filter((c) => CJK_CHAR_RE.test(c));
    const isKnown =
      isCjk &&
      (knownVocab.has(chunk) || (chars.length > 0 && chars.every((c) => knownVocab.has(c))));
    return {
      text: chunk,
      pinyin: tokenPinyin,
      isCjk,
      isKnown,
    };
  });
}

/**
 * Computes known vocabulary coverage percentage and out-of-level token ratio
 * over the CJK tokens of a sentence or story.
 */
export function computeOutOfLevelRatio(tokens: string[], knownVocab: Set<string>): CoverageMetrics {
  const cjkTokens = tokens.filter((t) => CJK_CHAR_RE.test(t));
  const total = cjkTokens.length;
  if (total === 0) {
    return {
      total_cjk_tokens: 0,
      known_tokens: 0,
      unknown_tokens: 0,
      vocab_coverage_pct: 100,
      out_of_level_ratio: 0,
    };
  }

  let known = 0;
  for (const token of cjkTokens) {
    const chars = Array.from(token).filter((c) => CJK_CHAR_RE.test(c));
    if (knownVocab.has(token) || (chars.length > 0 && chars.every((c) => knownVocab.has(c)))) {
      known += 1;
    }
  }
  const unknown = total - known;
  const vocabCoveragePct = Math.round((known / total) * 1000) / 10;
  const outOfLevelRatio = Math.round((unknown / total) * 1000) / 1000;

  return {
    total_cjk_tokens: total,
    known_tokens: known,
    unknown_tokens: unknown,
    vocab_coverage_pct: vocabCoveragePct,
    out_of_level_ratio: outOfLevelRatio,
  };
}
