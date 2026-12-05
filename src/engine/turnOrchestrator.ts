import { OnDeviceLlmEngine } from "@/engine/llmEngine";
import type { PromptChatMessage } from "@/engine/prompts";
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
 * Audio / Text -> whisper.rn STT -> llama.rn LLM (JSON Schema) -> Pinyin -> SQLite -> expo-speech TTS,
 * managing `resident` vs `sequential` RAM mode automatically.
 */
export class OnDeviceTurnOrchestrator {
  readonly db: LocalSpeakOnDb;
  readonly modelManager: ModelManager;
  readonly llm: OnDeviceLlmEngine;
  readonly stt: OnDeviceSttEngine;
  readonly vad: OnDeviceVadSession;
  readonly tts: OnDeviceTtsService;
  private recommendedThreads = 4;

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

  async executeTurn(params: {
    sessionId: string;
    audioUri?: string;
    durationHintSec?: number;
    text?: string;
    speakReply?: boolean;
  }): Promise<MessageTurn> {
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

    if (params.audioUri) {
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

    const priorTurns = this.db.listTurns(session.id).slice(-3);
    const history: PromptChatMessage[] = [];
    for (const past of priorTurns) {
      history.push({ role: "user", content: past.user_text });
      history.push({ role: "assistant", content: past.assistant_reply });
    }

    const roleplay = this.db.getRoleplay(session.roleplay_preset_id);
    await this.ensureLlmLoaded();

    const llmStart = Date.now();
    const reply = await this.llm.generateTutorReply({
      userText,
      targetLanguage: session.target_language,
      nativeLanguage: session.native_language,
      cefrLevel: session.cefr_level,
      topic: session.topic,
      roleplay: roleplay ? `${roleplay.title} — ${roleplay.system_directive}` : null,
      history,
      lowConfidenceWords: pronunciation?.flagged_words ?? null,
    });
    const llmMs = Date.now() - llmStart;

    const turn = this.db.appendTurn({
      session_id: session.id,
      user_text: userText,
      assistant_reply: reply.reply,
      translation: reply.translation,
      pinyin: reply.pinyin,
      hanzi: reply.hanzi,
      user_audio_uri: params.audioUri ?? null,
      corrections: reply.corrections,
      pronunciation,
      suggested_followups: reply.suggested_followups,
      latency_ms: {
        stt_ms: sttMs,
        llm_ms: llmMs,
        total_ms: Date.now() - t0,
      },
      duration_sec: durationSec,
    });

    if (params.speakReply !== false) {
      this.tts.speak(reply.reply, {
        language: session.target_language,
        rate: settings.tts_speed,
        interrupt: true,
      });
    }

    return turn;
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
}
