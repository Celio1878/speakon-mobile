import { OnDeviceLlmEngine } from "@/engine/llmEngine";
import { containsCjk, toToneMarkedPinyin } from "@/engine/pinyinEnricher";
import { scoreRepeatAfterMe } from "@/engine/pronunciation";
import type { SpeakOnLangCode } from "@/lib/languages";
import { buildFreeTopicGreeting, type PromptChatMessage } from "@/engine/prompts";
import { isLikelySelfEcho } from "@/engine/speechGuards";
import { OnDeviceSttEngine } from "@/engine/sttEngine";
import type { OnDeviceTtsService } from "@/engine/ttsService";
import { OnDeviceVadSession } from "@/engine/vadSession";
import type { ModelManager } from "@/models/modelManager";
import type { LocalSpeakOnDb } from "@/storage/localDatabase";
import type {
  ComposeResult,
  DissectResult,
  GeneratedStory,
  MessageTurn,
  NuanceResult,
  PronunciationResult,
} from "@/types/domain";

/**
 * Coordinates the full on-device SpeakOn pipeline:
 * Audio / Text -> whisper.rn Fast Greedy STT -> llama.rn Plain-Text Streaming LLM
 * -> Local Pinyin -> SQLite -> Sentence-Streamed expo-speech TTS,
 * plus lazy cached Translation & Corrections and resident background warmup.
 */
export class OnDeviceTurnOrchestrator {
  readonly db: LocalSpeakOnDb;
  readonly modelManager: ModelManager;
  readonly llm: OnDeviceLlmEngine;
  readonly stt: OnDeviceSttEngine;
  readonly vad: OnDeviceVadSession;
  readonly tts: OnDeviceTtsService;
  private recommendedThreads = 4;
  private warmupPromise: Promise<void> | null = null;

  constructor(params: {
    db: LocalSpeakOnDb;
    modelManager: ModelManager;
    tts: OnDeviceTtsService;
    recommendedThreads?: number;
  }) {
    this.db = params.db;
    this.modelManager = params.modelManager;
    this.tts = params.tts;
    this.recommendedThreads = params.recommendedThreads ?? 4;
    this.llm = new OnDeviceLlmEngine();
    this.stt = new OnDeviceSttEngine();
    this.vad = new OnDeviceVadSession();

    this.modelManager.registerUnloadHooks({
      llm: () => this.llm.unload(),
      stt: () => this.stt.unload(),
      vad: () => this.vad.unload(),
    });
  }

  private async ensureSttLoaded(): Promise<void> {
    const sttSpec = this.modelManager.getActiveModelPath("stt");
    if (!sttSpec) {
      throw new Error("No on-device Whisper STT model installed. Download models first.");
    }
    const settings = this.db.getSettings();
    if (settings.memory_mode === "sequential" && this.llm.isLoaded()) {
      await this.llm.unload();
    }
    await this.stt.loadModel(sttSpec.fileUri);
  }

  async ensureLlmLoaded(): Promise<string> {
    const llmSpec = this.modelManager.getActiveModelPath("llm");
    if (!llmSpec) {
      throw new Error("No on-device LLM model installed. Download models first.");
    }
    const settings = this.db.getSettings();
    if (settings.memory_mode === "sequential" && this.stt.isLoaded()) {
      await this.stt.unload();
    }
    await this.llm.loadModel(llmSpec.fileUri, this.recommendedThreads);
    return llmSpec.filename;
  }

  async ensureVadLoaded(): Promise<void> {
    const vadSpec = this.modelManager.getActiveModelPath("vad");
    await this.vad.loadVad(vadSpec?.fileUri ?? null);
  }

  /**
   * Preloads STT, LLM, and VAD contexts sequentially in the background when `resident` mode is active.
   */
  async warmupModels(): Promise<void> {
    if (this.warmupPromise) {
      return this.warmupPromise;
    }
    this.warmupPromise = (async () => {
      const settings = this.db.getSettings();
      if (settings.memory_mode !== "resident") return;

      const sttSpec = this.modelManager.getActiveModelPath("stt");
      if (sttSpec && !this.stt.isLoaded()) {
        await this.stt.loadModel(sttSpec.fileUri).catch(() => undefined);
      }
      const llmSpec = this.modelManager.getActiveModelPath("llm");
      if (llmSpec && !this.llm.isLoaded()) {
        await this.llm.loadModel(llmSpec.fileUri, this.recommendedThreads).catch(() => undefined);
      }
      const vadSpec = this.modelManager.getActiveModelPath("vad");
      if (vadSpec) {
        await this.vad.loadVad(vadSpec.fileUri).catch(() => undefined);
      }
    })().finally(() => {
      this.warmupPromise = null;
    });
    return this.warmupPromise;
  }

  /**
   * Seeds a new session with its roleplay starter prompt or localized free-topic greeting
   * and speaks it aloud immediately.
   */
  seedSessionStarter(sessionId: string, speakStarter = true): MessageTurn | null {
    const session = this.db.getSession(sessionId);
    if (!session) return null;
    const existing = this.db.listTurns(session.id);
    if (existing.length > 0) {
      return existing[0];
    }

    const roleplay = this.db.getRoleplay(session.roleplay_preset_id);
    const starterText =
      roleplay?.starter_prompt?.trim() ||
      buildFreeTopicGreeting(session.target_language, session.topic);

    const isZh = session.target_language === "zh" && containsCjk(starterText);
    const turn = this.db.appendTurn({
      session_id: session.id,
      user_text: "",
      assistant_reply: starterText,
      translation: "",
      hanzi: isZh ? starterText : null,
      pinyin: isZh ? toToneMarkedPinyin(starterText) : null,
      corrections: [],
      corrections_checked: true,
      duration_sec: 0,
    });

    if (speakStarter) {
      const settings = this.db.getSettings();
      this.tts.speak(starterText, {
        language: session.target_language,
        rate: settings.tts_speed,
        interrupt: true,
      });
    }
    return turn;
  }

  async executeTurn(params: {
    sessionId: string;
    audioUri?: string;
    pcm16?: Int16Array;
    saveUserAudio?: () => string;
    durationHintSec?: number;
    text?: string;
    speakReply?: boolean;
    lastTutorReply?: string;
    msSinceTtsEnded?: number;
    onUserTranscript?: (text: string) => void;
    onPartialReply?: (text: string) => void;
  }): Promise<MessageTurn | null> {
    const session = this.db.getSession(params.sessionId);
    if (!session) {
      throw new Error("Conversation session not found");
    }
    const settings = this.db.getSettings();
    const t0 = Date.now();
    let userText = params.text?.trim() ?? "";
    let durationSec = params.durationHintSec ?? 0;
    let pronunciation: PronunciationResult | null = null;
    let sttMs: number | undefined;

    if (params.pcm16) {
      await this.ensureSttLoaded();
      const sttStart = Date.now();
      const sttOut = await this.stt.transcribePcm16(
        params.pcm16,
        session.target_language,
        durationSec,
        this.recommendedThreads,
      );
      sttMs = Date.now() - sttStart;
      userText = sttOut.text.trim();
      durationSec = sttOut.durationSec;
      pronunciation = sttOut.pronunciation;
      if (!userText) {
        return null;
      }
    } else if (params.audioUri) {
      await this.ensureSttLoaded();
      const sttStart = Date.now();
      const sttOut = await this.stt.transcribeFile(
        params.audioUri,
        session.target_language,
        durationSec,
        this.recommendedThreads,
      );
      sttMs = Date.now() - sttStart;
      userText = sttOut.text.trim();
      durationSec = sttOut.durationSec;
      pronunciation = sttOut.pronunciation;
      if (!userText) {
        throw new Error("No speech detected in audio recording");
      }
    } else if (!userText) {
      throw new Error("Provide either spoken audio or a message");
    }

    if (
      (params.pcm16 || params.audioUri) &&
      params.lastTutorReply &&
      isLikelySelfEcho(userText, params.lastTutorReply, params.msSinceTtsEnded ?? 99999)
    ) {
      return null;
    }

    params.onUserTranscript?.(userText);

    const allTurns = this.db.listTurns(session.id);
    const openingLine =
      allTurns[0] && !allTurns[0].user_text.trim() ? allTurns[0].assistant_reply : null;
    const spokenTurns = allTurns.filter((item) => item.user_text.trim().length > 0).slice(-8);
    const recentTutorReplies = allTurns
      .map((item) => item.assistant_reply.trim())
      .filter(Boolean)
      .slice(-4);
    const history: PromptChatMessage[] = [];
    for (const past of spokenTurns) {
      history.push({ role: "user", content: past.user_text });
      history.push({ role: "assistant", content: past.assistant_reply });
    }

    const roleplay = this.db.getRoleplay(session.roleplay_preset_id);
    await this.ensureLlmLoaded();

    let spokenCount = 0;
    let ttfaMs: number | undefined;
    const speakStreamedSentence = (sentence: string) => {
      if (params.speakReply === false) return;
      if (ttfaMs === undefined) {
        ttfaMs = Date.now() - t0;
      }
      this.tts.speak(sentence, {
        language: session.target_language,
        rate: settings.tts_speed,
        interrupt: spokenCount === 0,
      });
      spokenCount += 1;
    };

    const streamed = await this.llm.streamTutorReply(
      {
        sessionId: session.id,
        userText,
        targetLanguage: session.target_language,
        cefrLevel: session.cefr_level,
        topic: session.topic,
        roleplay: roleplay ? `${roleplay.title} — ${roleplay.system_directive}` : null,
        openingLine,
        style: settings.conversation_style,
        recentTutorReplies,
        history,
      },
      {
        onPartialText: params.onPartialReply,
        onSentenceReady: speakStreamedSentence,
      },
    );

    if (spokenCount === 0 && params.speakReply !== false && streamed.reply) {
      speakStreamedSentence(streamed.reply);
    }

    const isZh = session.target_language === "zh" && containsCjk(streamed.reply);
    const hanzi = isZh ? streamed.reply : null;
    const pinyin = isZh ? toToneMarkedPinyin(streamed.reply) : null;

    let savedAudioUri = params.audioUri ?? null;
    if (!savedAudioUri && params.saveUserAudio) {
      try {
        savedAudioUri = params.saveUserAudio();
      } catch {
        savedAudioUri = null;
      }
    }

    return this.db.appendTurn({
      session_id: session.id,
      user_text: userText,
      assistant_reply: streamed.reply,
      translation: "",
      pinyin,
      hanzi,
      user_audio_uri: savedAudioUri,
      corrections: [],
      corrections_checked: false,
      pronunciation,
      suggested_followups: [],
      latency_ms: {
        stt_ms: sttMs,
        ttft_ms: streamed.ttftMs,
        ttfa_ms: ttfaMs,
        llm_ms: streamed.llmMs,
        total_ms: Date.now() - t0,
      },
      duration_sec: durationSec,
    });
  }

  /**
   * Lazily translates a tutor reply into the learner's native language and caches it in SQLite.
   */
  async translateTurn(sessionId: string, turnId: string): Promise<MessageTurn> {
    const session = this.db.getSession(sessionId);
    const turn = this.db.getTurn(turnId);
    if (!session || !turn) {
      throw new Error("Conversation turn not found");
    }
    if (turn.translation.trim()) {
      return turn;
    }

    await this.ensureLlmLoaded();
    const translation = await this.llm.translateText({
      text: turn.assistant_reply,
      targetLanguage: session.target_language,
      nativeLanguage: session.native_language,
    });
    return (
      this.db.updateTurnCoaching(turn.id, {
        translation: translation || turn.assistant_reply,
      }) ?? turn
    );
  }

  /**
   * Lazily runs lean grammar coaching on the user's utterance and caches it in SQLite.
   */
  async analyzeTurnCorrections(sessionId: string, turnId: string): Promise<MessageTurn> {
    const session = this.db.getSession(sessionId);
    const turn = this.db.getTurn(turnId);
    if (!session || !turn) {
      throw new Error("Conversation turn not found");
    }
    if (turn.corrections_checked || !turn.user_text.trim()) {
      return turn;
    }

    await this.ensureLlmLoaded();
    const corrections = await this.llm.analyzeCorrections({
      userText: turn.user_text,
      targetLanguage: session.target_language,
      nativeLanguage: session.native_language,
      cefrLevel: session.cefr_level,
      lowConfidenceWords: turn.pronunciation?.flagged_words ?? null,
    });
    return (
      this.db.updateTurnCoaching(turn.id, {
        corrections,
        corrections_checked: true,
      }) ?? turn
    );
  }

  async dissectSentence(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<DissectResult> {
    await this.ensureLlmLoaded();
    return this.llm.dissectSentence(params);
  }

  async compareNuance(params: {
    words: string[];
    nativeLang: string;
  }): Promise<NuanceResult> {
    await this.ensureLlmLoaded();
    return this.llm.compareNuance(params);
  }

  async coachComposition(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<ComposeResult> {
    await this.ensureLlmLoaded();
    return this.llm.coachComposition(params);
  }

  async generateStory(params: {
    topic: string;
    nativeLang: string;
    hskLevel: number;
    lengthSentences: number;
  }): Promise<GeneratedStory> {
    await this.ensureLlmLoaded();
    return this.llm.generateStory(params);
  }

  /**
   * Transcribes a learner's Shadow / Repeat-After-Me attempt via STT and scores accuracy against the reference line.
   */
  async scoreShadowAttempt(params: {
    referenceText: string;
    audioPcm16?: Int16Array;
    audioUri?: string;
    language: SpeakOnLangCode;
    durationSec?: number;
  }): Promise<{ transcript: string; score: number; durationSec: number }> {
    await this.ensureSttLoaded();
    const durationSec = Math.max(0.5, params.durationSec ?? 2.0);
    const sttOut = params.audioPcm16
      ? await this.stt.transcribePcm16(
          params.audioPcm16,
          params.language,
          durationSec,
          this.recommendedThreads,
        )
      : params.audioUri
        ? await this.stt.transcribeFile(
            params.audioUri,
            params.language,
            durationSec,
            this.recommendedThreads,
          )
        : null;

    if (!sttOut) {
      throw new Error("No audio supplied for shadow attempt");
    }
    const transcript = sttOut.text.trim();
    const score = scoreRepeatAfterMe(params.referenceText, transcript);
    return {
      transcript,
      score,
      durationSec: sttOut.durationSec,
    };
  }
}
