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
