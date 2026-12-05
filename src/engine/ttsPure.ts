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
 * Resolves whether to pass an explicit native voice identifier.
 * On Android, `expo-speech` throws `NullPointerException: getVoices(...) must not be null`
 * when `options.voice` is provided while `textToSpeech.voices` is null, so Android uses locale matching only.
 */
export function resolveSpeechVoiceOption(
  platformOs: string,
  cachedVoiceId?: string,
): string | undefined {
  if (platformOs === "android") {
    return undefined;
  }
  return cachedVoiceId || undefined;
}
