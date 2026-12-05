import type { PronunciationResult, PronunciationWord } from "@/types/domain";

export interface WhisperTokenInput {
  text: string;
  t0: number;
  t1: number;
  p?: number;
}

/**
 * Convert raw whisper.cpp token timestamps & probabilities into word-level scores,
 * flagging any spoken word below the confidence threshold.
 */
export function whisperTokensToWords(
  tokens: WhisperTokenInput[],
  lowConfThreshold = 0.6,
): PronunciationWord[] {
  const grouped: Array<{ text: string; start: number; end: number; probs: number[] }> = [];

  for (const tok of tokens) {
    const rawText = tok.text ?? "";
    const trimmed = rawText.trim();
    if (!trimmed) continue;
    // Skip special Whisper control tokens like [_BEG_], [_TT_123], [BLANK_AUDIO]
    if (/^\[_?.*\]$/.test(trimmed)) continue;

    const prob = typeof tok.p === "number" && Number.isFinite(tok.p) ? Math.max(0, Math.min(1, tok.p)) : 0.85;
    const startsNewWord = rawText.startsWith(" ") || grouped.length === 0 || /[\u4e00-\u9fff]/.test(trimmed);

    if (startsNewWord || /^[,.;!?，。！？]$/.test(trimmed)) {
      if (/^[,.;!?，。！？]+$/.test(trimmed)) continue;
      grouped.push({
        text: trimmed,
        start: Math.max(0, tok.t0 / 100),
        end: Math.max(0, tok.t1 / 100),
        probs: [prob],
      });
    } else {
      const prev = grouped[grouped.length - 1];
      prev.text += trimmed;
      prev.end = Math.max(prev.end, tok.t1 / 100);
      prev.probs.push(prob);
    }
  }

  return grouped.map((item) => {
    const avgProb = item.probs.reduce((a, b) => a + b, 0) / item.probs.length;
    const rounded = Math.round(avgProb * 10000) / 10000;
    return {
      text: item.text,
      start: Math.round(item.start * 100) / 100,
      end: Math.round(item.end * 100) / 100,
      probability: rounded,
      flagged: rounded < lowConfThreshold,
    };
  });
}

export function computePronunciationScore(
  transcriptText: string,
  words: PronunciationWord[],
): PronunciationResult {
  if (words.length === 0) {
    return {
      overall_score: transcriptText.trim() ? 88.0 : 0.0,
      flagged_words: [],
      words: [],
    };
  }
  const probs = words.map((w) => Math.max(0, Math.min(1, w.probability)));
  const overall = Math.round((probs.reduce((a, b) => a + b, 0) / probs.length) * 1000) / 10;
  const flagged = words.filter((w) => w.flagged && w.text.trim()).map((w) => w.text.trim());
  return {
    overall_score: overall,
    flagged_words: flagged,
    words,
  };
}

function normalizeForDistance(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim();
}

export function scoreRepeatAfterMe(reference: string, hypothesis: string): number {
  const refNorm = normalizeForDistance(reference);
  const hypNorm = normalizeForDistance(hypothesis);
  if (!refNorm && !hypNorm) return 100.0;
  if (!refNorm || !hypNorm) return 0.0;

  const n = refNorm.length;
  const m = hypNorm.length;
  let dp = Array.from({ length: m + 1 }, (_, idx) => idx);
  for (let i = 1; i <= n; i += 1) {
    const next = new Array<number>(m + 1);
    next[0] = i;
    for (let j = 1; j <= m; j += 1) {
      const cost = refNorm[i - 1] === hypNorm[j - 1] ? 0 : 1;
      next[j] = Math.min(dp[j] + 1, next[j - 1] + 1, dp[j - 1] + cost);
    }
    dp = next;
  }
  const dist = dp[m];
  return Math.round(Math.max(0, (1 - dist / Math.max(n, m)) * 100) * 10) / 10;
}
