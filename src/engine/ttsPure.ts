import type { SpeakOnLangCode } from "@/lib/languages";

export const BCP47_MAP: Record<SpeakOnLangCode, string> = {
  en: "en-US",
  es: "es-ES",
  zh: "zh-CN",
  pt: "pt-BR",
  de: "de-DE",
  it: "it-IT",
  fr: "fr-FR",
};

const MAX_TTS_CHUNK_CHARS = 3500;
const CJK_CHAR_RE = /[\u4e00-\u9fff]/g;
const ABBREVIATION_END_RE = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Sr|Sra|Prof|St|vs|etc|[A-Z])\.$/i;

function isMeaningfulClause(clause: string): boolean {
  const trimmed = clause.trim();
  if (!trimmed) return false;
  const cjkCount = (trimmed.match(CJK_CHAR_RE) ?? []).length;
  if (cjkCount >= 2) return true;
  const nonSpaceLen = trimmed.replace(/\s+/g, "").length;
  return nonSpaceLen >= 8;
}

/**
 * Extracts completed spoken sentences from a streaming LLM text buffer for early TTS playback.
 */
export function extractReadySentences(
  buffer: string,
  flush = false,
): { sentences: string[]; remainder: string } {
  if (!buffer) return { sentences: [], remainder: "" };

  const sentences: string[] = [];
  const boundaryRe = /(\.\s+|!\s+|\?\s+|[。！？]\s*|\n+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = boundaryRe.exec(buffer)) !== null) {
    const endIdx = match.index + match[0].length;
    const candidate = buffer.slice(lastIndex, endIdx);
    const trimmedCandidate = candidate.trim();

    if (!trimmedCandidate) {
      lastIndex = endIdx;
      continue;
    }

    if (ABBREVIATION_END_RE.test(trimmedCandidate) || !isMeaningfulClause(trimmedCandidate)) {
      continue;
    }

    sentences.push(trimmedCandidate);
    lastIndex = endIdx;
  }

  let remainder = buffer.slice(lastIndex);
  if (flush) {
    const tail = remainder.trim();
    if (tail) {
      sentences.push(tail);
    }
    remainder = "";
  }

  return { sentences, remainder };
}

/**
 * Splits long TTS utterances at sentence or whitespace boundaries under Android's native length ceiling.
 */
export function splitTtsChunks(text: string, maxLen = MAX_TTS_CHUNK_CHARS): string[] {
  const normalized = text.trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < normalized.length) {
    let end = Math.min(normalized.length, cursor + maxLen);
    if (end < normalized.length) {
      const slice = normalized.slice(cursor, end);
      const sentenceIdx = Math.max(
        slice.lastIndexOf(". "),
        slice.lastIndexOf("! "),
        slice.lastIndexOf("? "),
        slice.lastIndexOf("。"),
      );
      if (sentenceIdx > maxLen * 0.4) {
        end = cursor + sentenceIdx + 1;
      } else {
        const spaceIdx = slice.lastIndexOf(" ");
        if (spaceIdx > maxLen * 0.4) {
          end = cursor + spaceIdx;
        }
      }
    }
    const piece = normalized.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
  }
  return chunks;
}

/**
 * Cleans markdown artifacts and awkward symbols for natural spoken prosody.
 */
export function normalizeTextForSpeech(text: string, lang: SpeakOnLangCode): string {
  const andWord: Record<SpeakOnLangCode, string> = {
    en: "and",
    es: "y",
    zh: "和",
    pt: "e",
    de: "und",
    it: "e",
    fr: "et",
  };

  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s*->\s*/g, ", ")
    .replace(/\s*&\s*/g, ` ${andWord[lang] ?? "and"} `)
    .replace(/\s*—\s*|\s*--\s*/g, ", ")
    .replace(/\.{3,}|…/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export interface OsVoiceCandidate {
  identifier: string;
  name?: string;
  quality?: string;
  language?: string;
}

export interface RankedOsVoice {
  identifier: string;
  name: string;
  quality: string;
  language: string;
  isEnhanced: boolean;
  score: number;
}

/**
 * Ranks OS TTS voices for naturalness: prioritizes Enhanced/Premium/Neural/Siri/Google-local
 * voices with exact locale matches while demoting robotic compact/eloquence/espeak fallbacks.
 */
export function rankOsVoicesForLanguage(
  voices: readonly OsVoiceCandidate[],
  lang: SpeakOnLangCode,
  platformOs: string,
): RankedOsVoice[] {
  const targetTag = BCP47_MAP[lang].toLowerCase();
  const prefix = lang.toLowerCase();

  const matching = voices.filter((v) => v?.language?.toLowerCase().startsWith(prefix));
  const ranked: RankedOsVoice[] = matching.map((v) => {
    const id = v.identifier || "";
    const name = v.name || id;
    const language = v.language || "";
    const quality = v.quality || "Default";
    const lowerId = id.toLowerCase();
    const lowerName = name.toLowerCase();
    const isExactLocale = language.toLowerCase() === targetTag;
    const isEnhanced =
      quality.toLowerCase() === "enhanced" ||
      /premium|enhanced|neural|wavenet|natural|siri/i.test(lowerId + " " + lowerName);

    let score = 0;
    if (isExactLocale) score += 50;
    if (quality.toLowerCase() === "enhanced") score += 45;
    if (/premium/i.test(lowerId)) score += 35;
    if (/neural|wavenet|natural/i.test(lowerId + " " + lowerName)) score += 30;
    if (/siri|samantha|daniel|luciana|tingting|meijia|sinji|yuna/i.test(lowerId + " " + lowerName)) {
      score += 18;
    }
    if (platformOs === "android" && lowerId.includes("-local") && !lowerId.includes("-network")) {
      score += 15;
    }
    if (/compact|eloquence|espeak|network/i.test(lowerId)) {
      score -= 35;
    }

    return {
      identifier: id,
      name,
      quality,
      language,
      isEnhanced,
      score,
    };
  });

  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return ranked;
}

/**
 * Resolves whether to pass an explicit native voice identifier.
 * On Android, `expo-speech` throws `NullPointerException: getVoices(...) must not be null`
 * when `options.voice` is provided while native `textToSpeech.voices` is null, so explicit
 * voice IDs are only passed on Android once `getAvailableVoicesAsync()` has succeeded cleanly.
 */
export function resolveSpeechVoiceOption(
  platformOs: string,
  cachedVoiceId?: string,
  androidVoicesVerified = false,
): string | undefined {
  if (platformOs === "android" && !androidVoicesVerified) {
    return undefined;
  }
  return cachedVoiceId || undefined;
}
