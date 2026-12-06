import { initLlama, type LlamaContext, type TokenData } from "llama.rn";
import { Platform } from "react-native";
import type { CefrLevel, SpeakOnLangCode } from "@/lib/languages";
import { enrichMandarinReply, toToneMarkedPinyin } from "@/engine/pinyinEnricher";
import { applyToneSandhi } from "@/lib/mandarinLinguistics";
import {
  COMPOSE_SCHEMA,
  CORRECTIONS_SCHEMA,
  DISSECT_SCHEMA,
  NUANCE_SCHEMA,
  STORY_SCHEMA,
  TUTOR_REPLY_SCHEMA,
  buildComposeMessages,
  buildConversationMessages,
  buildCorrectionsMessages,
  buildDissectMessages,
  buildNuanceMessages,
  buildStoryMessages,
  buildTranslationMessages,
  buildTutorMessages,
  normalizeComposeResult,
  normalizeCorrectionsResult,
  normalizeDissectResult,
  normalizeNuanceResult,
  normalizeStoryResult,
  normalizeTutorReply,
  type PromptChatMessage,
} from "@/engine/prompts";
import {
  isEchoedTutorReply,
  looksLikeJsonPayload,
  sanitizeAssistantText,
} from "@/engine/speechGuards";
import { extractReadySentences } from "@/engine/ttsPure";
import type {
  ComposeResult,
  DissectResult,
  GeneratedStory,
  GrammarCorrection,
  NuanceResult,
  TutorReply,
} from "@/types/domain";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

const LOCALIZED_SAFE_FALLBACKS: Record<SpeakOnLangCode, string> = {
  en: "Interesting! Tell me a little more about that.",
  es: "¡Qué interesante! Cuéntame un poco más sobre eso.",
  zh: "很有意思！你能再多说一点吗？",
  pt: "Que interessante! Me conte um pouco mais sobre isso.",
  de: "Interessant! Erzähl mir ein bisschen mehr darüber.",
  it: "Interessante! Raccontami qualcosa in più.",
  fr: "Intéressant ! Dis-m'en un peu plus à ce sujet.",
};

const TUTOR_STOP_WORDS = [
  "\n\n",
  "User:",
  "Learner:",
  "Assistant:",
  "<|im_end|>",
  "<|endoftext|>",
];

function stripIncrementalThinking(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/<\|(?:im_start|im_end|endoftext|eot_id)\|>/gi, "");
}

/**
 * Serialized on-device GGUF inference engine powered by `llama.rn` (`llama.cpp` + JSI)
 * with quantized KV caching, streaming plain-text voice replies, and JSON Schema coaching.
 */
export class OnDeviceLlmEngine {
  private ctx: LlamaContext | null = null;
  private loadedPath: string | null = null;
  private activeContextTag: string | null = null;
  private mutex: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(fn, fn);
    this.mutex = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  isLoaded(): boolean {
    return this.ctx !== null;
  }

  getLoadedPath(): string | null {
    return this.loadedPath;
  }

  async loadModel(fileUri: string, threads = 4): Promise<void> {
    const cleanPath = toNativePath(fileUri);
    const effectiveThreads =
      Platform.OS === "android"
        ? Math.min(4, Math.max(2, threads))
        : Math.min(6, Math.max(2, threads));

    return this.runSerialized(async () => {
      if (this.ctx && this.loadedPath === cleanPath) {
        return;
      }
      if (this.ctx) {
        await this.ctx.release();
        this.ctx = null;
        this.loadedPath = null;
        this.activeContextTag = null;
      }
      this.ctx = await initLlama({
        model: cleanPath,
        n_ctx: 1536,
        n_batch: 256,
        n_threads: effectiveThreads,
        n_gpu_layers: Platform.OS === "ios" ? 99 : 0,
        flash_attn_type: "auto",
        cache_type_k: "q8_0",
        cache_type_v: "q8_0",
        ctx_shift: true,
        use_mmap: true,
        use_mlock: false,
      });
      this.loadedPath = cleanPath;
      this.activeContextTag = null;
    });
  }

  async unload(): Promise<void> {
    return this.runSerialized(async () => {
      if (this.ctx) {
        await this.ctx.release();
        this.ctx = null;
        this.loadedPath = null;
        this.activeContextTag = null;
      }
    });
  }

  async stopActiveGeneration(): Promise<void> {
    try {
      await this.ctx?.stopCompletion();
    } catch {
      // Ignore if idle or already released.
    }
  }

  private async prepareContextTag(tag: string): Promise<void> {
    if (this.ctx && this.activeContextTag !== null && this.activeContextTag !== tag) {
      await this.ctx.clearCache(false).catch(() => undefined);
    }
    this.activeContextTag = tag;
  }

  private async runJsonCompletion(
    messages: PromptChatMessage[],
    schema: object,
    nPredict: number,
    contextTag = "studio",
  ): Promise<string> {
    return this.runSerialized(async () => {
      if (!this.ctx) {
        throw new Error("On-device LLM is not loaded. Download a model in Model Manager first.");
      }
      await this.prepareContextTag(contextTag);
      const res = await this.ctx.completion({
        messages,
        n_predict: nPredict,
        temperature: 0.3,
        penalty_repeat: 1.1,
        enable_thinking: false,
        reasoning_format: "none",
        response_format: {
          type: "json_schema",
          json_schema: {
            strict: true,
            schema,
          },
        },
      });
      return res.content?.trim() || res.text?.trim() || "";
    });
  }

  /**
   * Streams a concise, plain-text conversational reply with KV prefix reuse,
   * anti-echo sampling penalties, sentence-boundary callbacks, and echo retry guard.
   */
  async streamTutorReply(
    params: {
      sessionId: string;
      userText: string;
      targetLanguage: SpeakOnLangCode;
      cefrLevel?: CefrLevel;
      topic?: string;
      roleplay?: string | null;
      openingLine?: string | null;
      history?: PromptChatMessage[];
    },
    callbacks?: {
      onPartialText?: (text: string) => void;
      onSentenceReady?: (sentence: string) => void;
    },
  ): Promise<{ reply: string; ttftMs: number; llmMs: number }> {
    return this.runSerialized(async () => {
      if (!this.ctx) {
        throw new Error("On-device LLM is not loaded. Download a model in Model Manager first.");
      }

      const startMs = Date.now();
      await this.prepareContextTag(`session:${params.sessionId}`);
      const messages = buildConversationMessages({
        userText: params.userText,
        targetLanguage: params.targetLanguage,
        cefrLevel: params.cefrLevel,
        topic: params.topic,
        roleplay: params.roleplay,
        openingLine: params.openingLine,
        history: params.history,
      });

      let ttftMs = 0;
      let rawAccumulated = "";
      let visibleSoFar = "";
      let sentenceBuffer = "";
      let sentencesEmitted = 0;
      let suppressedByJson = false;

      const handleToken = (data: TokenData) => {
        if (typeof data.content === "string") {
          const nextClean = stripIncrementalThinking(data.content);
          if (nextClean.length > visibleSoFar.length) {
            const delta = nextClean.slice(visibleSoFar.length);
            visibleSoFar = nextClean;
            sentenceBuffer += delta;
          }
        } else if (data.token) {
          rawAccumulated += data.token;
          const nextClean = stripIncrementalThinking(rawAccumulated);
          if (nextClean.length > visibleSoFar.length) {
            const delta = nextClean.slice(visibleSoFar.length);
            visibleSoFar = nextClean;
            sentenceBuffer += delta;
          }
        }

        const trimmedVisible = visibleSoFar.trim();
        if (!trimmedVisible) return;

        if (!ttftMs) {
          ttftMs = Date.now() - startMs;
        }

        if (looksLikeJsonPayload(trimmedVisible)) {
          suppressedByJson = true;
          const safePartial = sanitizeAssistantText(trimmedVisible);
          if (safePartial) {
            callbacks?.onPartialText?.(safePartial);
          }
          return;
        }

        const safePartial = sanitizeAssistantText(trimmedVisible);
        if (safePartial) {
          callbacks?.onPartialText?.(safePartial);
        }

        const { sentences, remainder } = extractReadySentences(sentenceBuffer, false);
        sentenceBuffer = remainder;
        for (const s of sentences) {
          const cleanSentence = sanitizeAssistantText(s);
          if (cleanSentence && !looksLikeJsonPayload(cleanSentence)) {
            sentencesEmitted += 1;
            callbacks?.onSentenceReady?.(cleanSentence);
          }
        }
      };

      const res = await this.ctx.completion(
        {
          messages,
          n_predict: 90,
          temperature: 0.65,
          top_p: 0.9,
          min_p: 0.05,
          penalty_repeat: 1.15,
          penalty_last_n: 64,
          dry_multiplier: 0.5,
          enable_thinking: false,
          reasoning_format: "none",
          stop: TUTOR_STOP_WORDS,
        },
        handleToken,
      );

      let finalReply = sanitizeAssistantText(
        res.content?.trim() || res.text?.trim() || visibleSoFar,
      );

      // Anti-echo retry guard (only if nothing was spoken yet or reply is empty).
      if (
        (!finalReply || isEchoedTutorReply(params.userText, finalReply)) &&
        sentencesEmitted === 0
      ) {
        await this.ctx.clearCache(false).catch(() => undefined);
        const retryMessages: PromptChatMessage[] = [
          ...messages.slice(0, -1),
          {
            role: "user",
            content: `${messages[messages.length - 1]?.content ?? params.userText}\n(Respond with a new reply and question; do not repeat my words.)`,
          },
        ];
        const retryRes = await this.ctx.completion({
          messages: retryMessages,
          n_predict: 70,
          temperature: 0.75,
          top_p: 0.9,
          min_p: 0.05,
          penalty_repeat: 1.25,
          penalty_last_n: 64,
          dry_multiplier: 0.7,
          enable_thinking: false,
          reasoning_format: "none",
          stop: TUTOR_STOP_WORDS,
        });
        const retried = sanitizeAssistantText(
          retryRes.content?.trim() || retryRes.text?.trim() || "",
        );
        if (retried && !isEchoedTutorReply(params.userText, retried)) {
          finalReply = retried;
        }
      }

      if (!finalReply) {
        finalReply = LOCALIZED_SAFE_FALLBACKS[params.targetLanguage] ?? LOCALIZED_SAFE_FALLBACKS.en;
      }

      callbacks?.onPartialText?.(finalReply);

      if (sentencesEmitted === 0) {
        callbacks?.onSentenceReady?.(finalReply);
      } else if (!suppressedByJson) {
        const tailClean = sanitizeAssistantText(sentenceBuffer);
        if (tailClean && !looksLikeJsonPayload(tailClean)) {
          callbacks?.onSentenceReady?.(tailClean);
        }
      }

      const llmMs = Date.now() - startMs;
      return {
        reply: finalReply,
        ttftMs: ttftMs || llmMs,
        llmMs,
      };
    });
  }

  async translateText(params: {
    text: string;
    targetLanguage: SpeakOnLangCode;
    nativeLanguage: string;
  }): Promise<string> {
    return this.runSerialized(async () => {
      if (!this.ctx) {
        throw new Error("On-device LLM is not loaded. Download a model in Model Manager first.");
      }
      await this.prepareContextTag("coach");
      const messages = buildTranslationMessages(params);
      const res = await this.ctx.completion({
        messages,
        n_predict: 80,
        temperature: 0.2,
        enable_thinking: false,
        reasoning_format: "none",
        stop: ["\n\n", "<|im_end|>", "<|endoftext|>"],
      });
      return sanitizeAssistantText(res.content?.trim() || res.text?.trim() || "");
    });
  }

  async analyzeCorrections(params: {
    userText: string;
    targetLanguage: SpeakOnLangCode;
    nativeLanguage: string;
    cefrLevel?: CefrLevel;
    lowConfidenceWords?: string[] | null;
  }): Promise<GrammarCorrection[]> {
    const messages = buildCorrectionsMessages(params);
    const raw = await this.runJsonCompletion(messages, CORRECTIONS_SCHEMA, 260, "coach");
    return normalizeCorrectionsResult(raw);
  }

  async generateTutorReply(params: {
    userText: string;
    targetLanguage: SpeakOnLangCode;
    nativeLanguage?: string;
    cefrLevel?: CefrLevel;
    topic?: string;
    roleplay?: string | null;
    history?: PromptChatMessage[];
    lowConfidenceWords?: string[] | null;
  }): Promise<TutorReply> {
    const messages = buildTutorMessages(params);
    const raw = await this.runJsonCompletion(messages, TUTOR_REPLY_SCHEMA, 220, "tutor-json");
    const parsed = normalizeTutorReply(raw);
    return params.targetLanguage === "zh" ? enrichMandarinReply(parsed) : parsed;
  }

  async dissectSentence(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<DissectResult> {
    const messages = buildDissectMessages(params);
    const raw = await this.runJsonCompletion(messages, DISSECT_SCHEMA, 420, "studio");
    const result = normalizeDissectResult(raw, params.text);
    const sandhi = applyToneSandhi(result.sentence);
    return {
      ...result,
      pinyin: sandhi.citationPinyin || result.pinyin || toToneMarkedPinyin(result.sentence),
      spoken_pinyin: sandhi.spokenPinyin || undefined,
      has_sandhi: sandhi.hasSandhi,
      segments: result.segments.map((seg) => ({
        ...seg,
        pinyin: seg.pinyin.trim() || applyToneSandhi(seg.word).spokenPinyin || toToneMarkedPinyin(seg.word),
      })),
    };
  }

  async compareNuance(params: {
    words: string[];
    nativeLang: string;
  }): Promise<NuanceResult> {
    const messages = buildNuanceMessages(params);
    const raw = await this.runJsonCompletion(messages, NUANCE_SCHEMA, 420, "studio");
    const result = normalizeNuanceResult(raw, params.words);
    return {
      ...result,
      profiles: result.profiles?.map((p) => ({
        ...p,
        pinyin: p.pinyin.trim() || applyToneSandhi(p.word).spokenPinyin || toToneMarkedPinyin(p.word),
      })),
      examples: result.examples.map((ex) => ({
        ...ex,
        pinyin: ex.pinyin.trim() || applyToneSandhi(ex.zh).spokenPinyin || toToneMarkedPinyin(ex.zh),
      })),
    };
  }

  async coachComposition(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<ComposeResult> {
    const messages = buildComposeMessages(params);
    const raw = await this.runJsonCompletion(messages, COMPOSE_SCHEMA, 420, "studio");
    const result = normalizeComposeResult(raw, params.text);
    return {
      ...result,
      corrected_pinyin:
        result.corrected_pinyin.trim() ||
        applyToneSandhi(result.corrected).spokenPinyin ||
        toToneMarkedPinyin(result.corrected),
      natural_pinyin:
        result.natural_pinyin.trim() ||
        applyToneSandhi(result.natural_native).spokenPinyin ||
        toToneMarkedPinyin(result.natural_native),
      rewrites: result.rewrites.map((r) => ({
        ...r,
        pinyin: r.pinyin.trim() || applyToneSandhi(r.zh).spokenPinyin || toToneMarkedPinyin(r.zh),
      })),
    };
  }

  async generateStory(params: {
    topic: string;
    nativeLang: string;
    hskLevel: number;
    lengthSentences: number;
  }): Promise<GeneratedStory> {
    const messages = buildStoryMessages(params);
    const raw = await this.runJsonCompletion(messages, STORY_SCHEMA, 480, "studio");
    const result = normalizeStoryResult(raw, params.topic, params.hskLevel, params.nativeLang);
    return {
      ...result,
      sentences: result.sentences.map((s) => ({
        ...s,
        pinyin:
          s.pinyin.trim() ||
          applyToneSandhi(s.simplified).spokenPinyin ||
          toToneMarkedPinyin(s.simplified),
      })),
    };
  }
}
