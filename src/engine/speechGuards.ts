import type { SpeakOnLangCode } from "@/lib/languages";

const CJK_RE = /[\u4e00-\u9fff]/;

const SHORT_CLIP_HALLUCINATIONS = new Set([
  "thank you",
  "thanks for watching",
  "thank you for watching",
  "thanks",
  "you",
  "bye",
  "mbc 뉴스",
  "subtitles by",
  "amara org",
  "谢谢观看",
  "请不吝点赞",
]);

/**
 * Normalizes text for overlap/similarity comparisons (NFKC, lowercase, punctuation stripped).
 */
export function normalizeForComparison(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripThinkAndFences(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/<\|(?:im_start|im_end|endoftext|eot_id)\|>/gi, "")
    .replace(/^```(?:json|text)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

/**
 * Returns true if the text appears to be a JSON object/array or truncated JSON payload.
 */
export function looksLikeJsonPayload(text: string): boolean {
  const cleaned = stripThinkAndFences(text);
  if (!cleaned) return false;
  if (cleaned.startsWith("{") || cleaned.startsWith("[")) return true;
  return /"(?:reply|translation|corrections|sentence|summary|grammar_feedback|suggested_followups)"\s*:/i.test(
    cleaned,
  );
}

function unescapeJsonString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\\r/g, "")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function extractReplyFromJsonLike(cleaned: string): string {
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const replyVal = (parsed as Record<string, unknown>).reply;
      if (typeof replyVal === "string" && replyVal.trim()) {
        return replyVal.trim();
      }
    }
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
        if (sliced && typeof sliced === "object" && !Array.isArray(sliced)) {
          const replyVal = (sliced as Record<string, unknown>).reply;
          if (typeof replyVal === "string" && replyVal.trim()) {
            return replyVal.trim();
          }
        }
      } catch {
        // Fall through to truncated string extraction.
      }
    }
  }

  const completeMatch = cleaned.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (completeMatch?.[1]) {
    return unescapeJsonString(completeMatch[1]).trim();
  }

  const truncatedMatch = cleaned.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)$/);
  if (truncatedMatch?.[1]) {
    return unescapeJsonString(truncatedMatch[1]).trim();
  }

  return "";
}

/**
 * Sanitizes assistant text by stripping reasoning tags, control tokens, speaker prefixes,
 * and recovering/discarding any JSON payload so raw JSON syntax never leaks to UI or TTS.
 */
export function sanitizeAssistantText(raw: string): string {
  let cleaned = stripThinkAndFences(raw);
  if (!cleaned) return "";

  if (looksLikeJsonPayload(cleaned)) {
    cleaned = extractReplyFromJsonLike(cleaned);
    if (!cleaned || looksLikeJsonPayload(cleaned)) {
      return "";
    }
  }

  cleaned = cleaned
    .replace(/^(?:SpeakOn|Tutor|Assistant|AI)\s*[:：\-]\s*/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) ||
    (cleaned.startsWith("“") && cleaned.endsWith("”") && cleaned.length >= 2)
  ) {
    const inner = cleaned.slice(1, -1).trim();
    if (inner && !inner.includes('"')) {
      cleaned = inner;
    }
  }

  return looksLikeJsonPayload(cleaned) ? "" : cleaned;
}

/**
 * Cleans Whisper transcription output, removing bracketed control markers,
 * non-speech annotations, and short-clip silence hallucinations.
 */
export function cleanWhisperTranscript(raw: string, durationSec = 0): string {
  const stripped = raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(
      /\((?:music|applause|laughter|silence|inaudible|background noise|blank audio|singing|coughing|sighing)[^)]*\)/gi,
      " ",
    )
    .replace(/♪+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!stripped) return "";
  if (/^[\p{P}\p{S}\s]+$/u.test(stripped)) return "";

  if (durationSec > 0 && durationSec < 1.5) {
    const norm = normalizeForComparison(stripped);
    if (SHORT_CLIP_HALLUCINATIONS.has(norm)) {
      return "";
    }
  }

  return stripped;
}

function tokenizeForOverlap(norm: string, useCjk: boolean): string[] {
  if (!norm) return [];
  if (useCjk) {
    const compact = norm.replace(/\s+/g, "");
    const chars = Array.from(compact);
    if (chars.length <= 1) return chars;
    const bigrams: string[] = [];
    for (let i = 0; i < chars.length - 1; i += 1) {
      bigrams.push(chars[i] + chars[i + 1]);
    }
    return bigrams;
  }
  return norm.split(" ").filter(Boolean);
}

/**
 * Computes token overlap in [0, 1] between `a` and `b` using CJK bigrams or Latin words.
 */
export function computeTokenOverlap(a: string, b: string): number {
  const normA = normalizeForComparison(a);
  const normB = normalizeForComparison(b);
  if (!normA || !normB) return 0;

  const useCjk = CJK_RE.test(normA) || CJK_RE.test(normB);
  const tokensA = tokenizeForOverlap(normA, useCjk);
  const tokensB = tokenizeForOverlap(normB, useCjk);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setB = new Set(tokensB);
  let matched = 0;
  for (const tok of tokensA) {
    if (setB.has(tok)) matched += 1;
  }
  return matched / Math.max(1, Math.min(tokensA.length, tokensB.length));
}

/**
 * Detects whether a Hands-Free STT transcript is likely an acoustic self-echo
 * of the tutor's just-spoken TTS reply within the post-playback window.
 */
export function isLikelySelfEcho(
  transcript: string,
  lastTutorReply: string,
  msSinceTtsEnded: number,
): boolean {
  if (!transcript.trim() || !lastTutorReply.trim()) return false;
  if (msSinceTtsEnded < 0 || msSinceTtsEnded > 3000) return false;

  const transcriptNorm = normalizeForComparison(transcript);
  const tutorNorm = normalizeForComparison(lastTutorReply);
  if (!transcriptNorm || !tutorNorm) return false;

  const hasCjk = CJK_RE.test(transcriptNorm);
  if (hasCjk) {
    const cjkLen = Array.from(transcriptNorm.replace(/\s+/g, "")).length;
    if (cjkLen < 6) return false;
  } else {
    const words = transcriptNorm.split(" ").filter(Boolean);
    if (words.length < 3) return false;
  }

  if (transcriptNorm === tutorNorm || tutorNorm.includes(transcriptNorm)) {
    return true;
  }

  const tokensT = tokenizeForOverlap(transcriptNorm, hasCjk || CJK_RE.test(tutorNorm));
  const tokensR = new Set(tokenizeForOverlap(tutorNorm, hasCjk || CJK_RE.test(tutorNorm)));
  if (tokensT.length === 0) return false;

  let matched = 0;
  for (const tok of tokensT) {
    if (tokensR.has(tok)) matched += 1;
  }
  return matched / tokensT.length >= 0.72;
}

/**
 * Detects when an LLM parroted the learner's utterance verbatim or near-verbatim.
 */
export function isEchoedTutorReply(userText: string, replyText: string): boolean {
  const userNorm = normalizeForComparison(userText);
  const replyNorm = normalizeForComparison(replyText);
  if (!userNorm || !replyNorm) return false;

  const useCjk = CJK_RE.test(userNorm) || CJK_RE.test(replyNorm);
  if (useCjk) {
    const userLen = Array.from(userNorm.replace(/\s+/g, "")).length;
    if (userLen < 5) {
      return userLen >= 2 && userNorm === replyNorm;
    }
  } else {
    const userWords = userNorm.split(" ").filter(Boolean);
    if (userWords.length < 3) {
      return userWords.length >= 2 && userNorm === replyNorm;
    }
  }

  if (replyNorm === userNorm) return true;

  const tokensU = tokenizeForOverlap(userNorm, useCjk);
  const tokensR = tokenizeForOverlap(replyNorm, useCjk);
  if (tokensU.length === 0 || tokensR.length === 0) return false;

  const setU = new Set(tokensU);
  const setR = new Set(tokensR);
  let intersection = 0;
  for (const tok of setU) {
    if (setR.has(tok)) intersection += 1;
  }
  const union = new Set([...setU, ...setR]).size;
  const jaccard = union > 0 ? intersection / union : 0;
  return jaccard >= 0.85;
}

function extractOpenerKey(text: string): string {
  const norm = normalizeForComparison(text);
  if (!norm) return "";
  if (CJK_RE.test(norm)) {
    const compact = norm.replace(/\s+/g, "");
    const chars = Array.from(compact);
    return chars.length >= 4 ? chars.slice(0, 6).join("") : "";
  }
  const words = norm.split(" ").filter(Boolean);
  return words.length >= 3 ? words.slice(0, 4).join(" ") : "";
}

function extractTrailingQuestion(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.includes("?") && !trimmed.includes("？")) return "";
  const clauses = trimmed.split(/[.!。！\n]+/).map((s) => s.trim()).filter(Boolean);
  for (let i = clauses.length - 1; i >= 0; i -= 1) {
    if (clauses[i].includes("?") || clauses[i].includes("？")) {
      return normalizeForComparison(clauses[i]);
    }
  }
  return "";
}

/**
 * Detects when a candidate tutor reply repeats an earlier tutor turn in wording,
 * opening phrase, or trailing question across recent turns.
 */
export function isRepetitiveTutorReply(
  candidateReply: string,
  recentTutorReplies: readonly string[],
): boolean {
  const candNorm = normalizeForComparison(candidateReply);
  if (!candNorm || recentTutorReplies.length === 0) return false;

  const candOpener = extractOpenerKey(candidateReply);
  const candQuestion = extractTrailingQuestion(candidateReply);

  for (const prior of recentTutorReplies.slice(-4)) {
    const priorNorm = normalizeForComparison(prior);
    if (!priorNorm) continue;
    if (candNorm === priorNorm) return true;

    const overlap = computeTokenOverlap(candidateReply, prior);
    if (overlap >= 0.62) return true;

    if (candOpener) {
      const priorOpener = extractOpenerKey(prior);
      if (priorOpener && candOpener === priorOpener && overlap >= 0.35) {
        return true;
      }
    }

    if (candQuestion && candQuestion.length >= 6) {
      const priorQuestion = extractTrailingQuestion(prior);
      if (priorQuestion && computeTokenOverlap(candQuestion, priorQuestion) >= 0.65) {
        return true;
      }
    }
  }

  return false;
}

const VARIED_SAFE_FALLBACKS: Record<SpeakOnLangCode, readonly string[]> = {
  en: [
    "Go ahead, I'm listening—what happened next?",
    "That's a fun angle. Tell me a bit more about how it went.",
    "Fair enough! How do you usually feel about things like that?",
    "Got it. What else stands out to you about it?",
  ],
  es: [
    "Sigue adelante, te escucho. ¿Qué pasó después?",
    "Buen punto. Cuéntame un poco más sobre esa experiencia.",
    "Tiene sentido. ¿Qué fue lo que más te llamó la atención?",
    "Claro, te entiendo. ¿Y cómo sueles manejar eso?",
  ],
  zh: [
    "挺有意思的，后来怎么样了？",
    "我明白了，你平时也经常这样做吗？",
    "听起来不错！你觉得最特别的地方是什么？",
    "有道理，你可以再多跟我说说细节吗？",
  ],
  pt: [
    "Pode continuar, estou ouvindo. O que aconteceu depois?",
    "Faz sentido! E como você costuma lidar com isso no dia a dia?",
    "Boa observação. O que mais chamou sua atenção nisso?",
    "Entendi. Me conta um pouco mais sobre essa parte.",
  ],
  de: [
    "Erzähl ruhig weiter, ich höre zu. Wie ging es dann weiter?",
    "Spannend! Wie gehst du normalerweise damit um?",
    "Das klingt nachvollziehbar. Was hat dich dabei am meisten überrascht?",
    "Alles klar. Magst du noch ein Detail dazu teilen?",
  ],
  it: [
    "Vai pure avanti, ti ascolto. Cos'è successo dopo?",
    "Interessante! Come ti trovi di solito in queste situazioni?",
    "Ha senso. Qual è la parte che ti è piaciuta di più?",
    "Capisco. Raccontami ancora un piccolo dettaglio.",
  ],
  fr: [
    "Continue, je t'écoute. Qu'est-ce qui s'est passé ensuite ?",
    "C'est un bon point. Comment tu gères ça d'habitude ?",
    "Je vois ! Qu'est-ce qui t'a le plus marqué là-dedans ?",
    "D'accord, raconte-moi un peu plus de détails.",
  ],
};

/**
 * Selects a natural localized fallback reply that has not appeared in recent tutor turns.
 */
export function pickVariedSafeFallback(
  lang: SpeakOnLangCode,
  recentTutorReplies: readonly string[] = [],
): string {
  const options = VARIED_SAFE_FALLBACKS[lang] ?? VARIED_SAFE_FALLBACKS.en;
  const recentSet = new Set(recentTutorReplies.map((r) => normalizeForComparison(r)));
  for (const candidate of options) {
    if (!recentSet.has(normalizeForComparison(candidate))) {
      return candidate;
    }
  }
  return options[recentTutorReplies.length % options.length];
}
