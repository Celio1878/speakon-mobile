import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import { Platform } from "react-native";
import type { NeuralTtsEngine } from "@/engine/neuralTtsEngine";
import {
  BCP47_MAP,
  type RankedOsVoice,
  normalizeTextForSpeech,
  rankOsVoicesForLanguage,
  resolveSpeechVoiceOption,
  splitTtsChunks,
} from "@/engine/ttsPure";
import { SPEAKON_LANGUAGES, type SpeakOnLangCode } from "@/lib/languages";
import { findDefaultSpeakerForLanguage, getVoicePacksForLanguage } from "@/models/voiceCatalog";
import type { VoicePackManager } from "@/models/voicePackManager";
import type { NeuralVoiceEngineType, VoicePreference } from "@/types/domain";

export interface VoiceReadinessEntry {
  code: SpeakOnLangCode;
  bcp47: string;
  available: boolean;
  voiceCount: number;
  enhancedCount: number;
  selectedVoiceId?: string;
}

export interface LanguageVoiceCatalog {
  neural: Array<{
    voiceId: string;
    packId: string;
    engine: NeuralVoiceEngineType;
    speakerId: number;
    label: string;
    gender: "female" | "male";
    style: string;
    installed: boolean;
  }>;
  os: RankedOsVoice[];
}

interface QueuedUtterance {
  text: string;
  language: SpeakOnLangCode;
  rate: number;
  voiceOverride?: VoicePreference;
}

interface ResolvedNeuralTarget {
  packId: string;
  dirUri: string;
  engineType: NeuralVoiceEngineType;
  speakerId: number;
}

/**
 * Unified offline Text-to-Speech queue supporting on-device neural voices
 * (Kokoro-82M & Piper VITS via Sherpa-ONNX with 2-stage sentence pre-synthesis)
 * and ranked Enhanced OS voices (`expo-speech`) as a zero-MB fallback.
 */
export class OnDeviceTtsService {
  private queue: QueuedUtterance[] = [];
  private speaking = false;
  private generation = 0;
  private cancelActiveUtterance: (() => void) | null = null;
  private listeners = new Set<(speaking: boolean) => void>();
  private voiceCache = new Map<SpeakOnLangCode, string>();
  private rankedVoicesCache = new Map<SpeakOnLangCode, RankedOsVoice[]>();
  private androidVoicesVerified = false;

  private neuralEngine: NeuralTtsEngine | null = null;
  private voicePackManager: VoicePackManager | null = null;
  private getVoicePreference?: (lang: SpeakOnLangCode) => VoicePreference | undefined;

  constructor(params?: {
    neuralEngine?: NeuralTtsEngine;
    voicePackManager?: VoicePackManager;
    getVoicePreference?: (lang: SpeakOnLangCode) => VoicePreference | undefined;
  }) {
    if (params) {
      this.configureNeuralBackend(params);
    }
  }

  configureNeuralBackend(params: {
    neuralEngine?: NeuralTtsEngine;
    voicePackManager?: VoicePackManager;
    getVoicePreference?: (lang: SpeakOnLangCode) => VoicePreference | undefined;
  }): void {
    this.neuralEngine = params.neuralEngine ?? this.neuralEngine;
    this.voicePackManager = params.voicePackManager ?? this.voicePackManager;
    this.getVoicePreference = params.getVoicePreference ?? this.getVoicePreference;
  }

  subscribeSpeaking(listener: (speaking: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.speaking);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    for (const cb of this.listeners) {
      cb(next);
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  async checkVoiceReadiness(): Promise<VoiceReadinessEntry[]> {
    let voices: Speech.Voice[] = [];
    try {
      const result = await Speech.getAvailableVoicesAsync();
      voices = Array.isArray(result) ? result : [];
      if (Platform.OS === "android" && voices.length > 0) {
        this.androidVoicesVerified = true;
      }
    } catch {
      voices = [];
      if (Platform.OS === "android") {
        this.androidVoicesVerified = false;
      }
    }

    const out: VoiceReadinessEntry[] = [];
    for (const meta of SPEAKON_LANGUAGES) {
      const targetTag = BCP47_MAP[meta.code];
      const ranked = rankOsVoicesForLanguage(voices, meta.code, Platform.OS);
      this.rankedVoicesCache.set(meta.code, ranked);
      const top = ranked[0];
      if (top?.identifier && (Platform.OS !== "android" || this.androidVoicesVerified)) {
        this.voiceCache.set(meta.code, top.identifier);
      }
      out.push({
        code: meta.code,
        bcp47: targetTag,
        available: ranked.length > 0,
        voiceCount: ranked.length,
        enhancedCount: ranked.filter((v) => v.isEnhanced).length,
        selectedVoiceId: top?.identifier,
      });
    }
    return out;
  }

  async listVoicesForLanguage(lang: SpeakOnLangCode): Promise<LanguageVoiceCatalog> {
    if (!this.rankedVoicesCache.has(lang)) {
      await this.checkVoiceReadiness();
    }
    const installedPacks = new Set(
      (this.voicePackManager?.listInstalled() ?? []).map((pack) => pack.id),
    );
    const packSpecs = getVoicePacksForLanguage(lang);
    const neural: LanguageVoiceCatalog["neural"] = [];
    for (const pack of packSpecs) {
      for (const sp of pack.speakers) {
        if (sp.language !== lang) continue;
        neural.push({
          voiceId: sp.voiceId,
          packId: pack.id,
          engine: pack.engine,
          speakerId: sp.sid,
          label: `${sp.name} · ${sp.style}`,
          gender: sp.gender,
          style: sp.style,
          installed: installedPacks.has(pack.id),
        });
      }
    }
    return {
      neural,
      os: this.rankedVoicesCache.get(lang) ?? [],
    };
  }

  speak(
    text: string,
    options?: {
      language?: SpeakOnLangCode;
      rate?: number;
      interrupt?: boolean;
      voiceOverride?: VoicePreference;
    },
  ): void {
    const language = options?.language ?? "en";
    const cleaned = normalizeTextForSpeech(text, language);
    const chunks = splitTtsChunks(cleaned);
    if (chunks.length === 0) return;

    if (options?.interrupt) {
      this.stop();
    }
    const rate = Math.max(0.6, Math.min(1.5, options?.rate ?? 1.0));
    for (const chunk of chunks) {
      this.queue.push({
        text: chunk,
        language,
        rate,
        voiceOverride: options?.voiceOverride,
      });
    }
    if (!this.speaking) {
      void this.drain(this.generation);
    }
  }

  enqueue(
    text: string,
    options?: { language?: SpeakOnLangCode; rate?: number; voiceOverride?: VoicePreference },
  ): void {
    this.speak(text, { ...options, interrupt: false });
  }

  stop(): void {
    this.generation += 1;
    this.queue = [];
    const cancel = this.cancelActiveUtterance;
    this.cancelActiveUtterance = null;
    cancel?.();
    try {
      void Speech.stop();
    } catch {
      // Ignore native stop errors when idle.
    }
    this.setSpeaking(false);
  }

  private resolveNeuralTarget(item: QueuedUtterance): ResolvedNeuralTarget | null {
    if (!this.neuralEngine?.isNativeSupported() || !this.voicePackManager) {
      return null;
    }
    const pref = item.voiceOverride ?? this.getVoicePreference?.(item.language);
    if (pref?.engine === "os") {
      return null;
    }

    const installed = this.voicePackManager.listInstalled();
    if (installed.length === 0) return null;

    if (pref?.engine === "neural" && pref.packId) {
      const matchedPack = installed.find((p) => p.id === pref.packId);
      if (matchedPack) {
        return {
          packId: matchedPack.id,
          dirUri: matchedPack.dirUri,
          engineType: matchedPack.engine,
          speakerId: pref.speakerId ?? 0,
        };
      }
    }

    // Auto mode: prefer installed Kokoro studio (EN/ZH) first, then Piper pack for target language.
    const packsForLang = getVoicePacksForLanguage(item.language);
    for (const spec of packsForLang) {
      const match = installed.find((p) => p.id === spec.id);
      if (match) {
        const speaker = findDefaultSpeakerForLanguage(spec.id, item.language);
        return {
          packId: match.id,
          dirUri: match.dirUri,
          engineType: match.engine,
          speakerId: speaker?.sid ?? 0,
        };
      }
    }
    return null;
  }

  private async drain(gen: number): Promise<void> {
    if (this.speaking || gen !== this.generation) return;
    this.setSpeaking(true);

    let prefetched: {
      item: QueuedUtterance;
      promise: Promise<{ fileUri: string; durationSec: number } | null>;
    } | null = null;

    try {
      while (this.queue.length > 0 && gen === this.generation) {
        const next = this.queue.shift();
        if (!next) continue;

        const neuralTarget = this.resolveNeuralTarget(next);
        if (neuralTarget && this.neuralEngine) {
          let synthResult: { fileUri: string; durationSec: number } | null = null;
          try {
            if (prefetched && prefetched.item === next) {
              synthResult = await prefetched.promise;
              prefetched = null;
            } else {
              synthResult = await this.neuralEngine.synthesizeToWavFile({
                packId: neuralTarget.packId,
                dirUri: neuralTarget.dirUri,
                engineType: neuralTarget.engineType,
                text: next.text,
                speakerId: neuralTarget.speakerId,
                speed: next.rate,
              });
            }
          } catch {
            synthResult = null;
          }

          if (gen !== this.generation) {
            if (synthResult) this.neuralEngine.cleanupTempFile(synthResult.fileUri);
            if (prefetched) {
              void prefetched.promise.then((r) => {
                if (r) this.neuralEngine?.cleanupTempFile(r.fileUri);
              });
            }
            break;
          }

          if (synthResult) {
            // 2-stage pipeline: synthesize upcoming sentence while playing current WAV.
            const peek = this.queue[0];
            if (peek && !prefetched) {
              const peekTarget = this.resolveNeuralTarget(peek);
              if (peekTarget) {
                const engineRef = this.neuralEngine;
                prefetched = {
                  item: peek,
                  promise: engineRef
                    .synthesizeToWavFile({
                      packId: peekTarget.packId,
                      dirUri: peekTarget.dirUri,
                      engineType: peekTarget.engineType,
                      text: peek.text,
                      speakerId: peekTarget.speakerId,
                      speed: peek.rate,
                    })
                    .catch(() => null),
                };
              }
            }

            try {
              await this.playWavFile(synthResult.fileUri, synthResult.durationSec, gen);
            } finally {
              this.neuralEngine.cleanupTempFile(synthResult.fileUri);
            }

            if (this.queue.length > 0 && gen === this.generation) {
              await this.sleepWithCancel(120, gen);
            }
            continue;
          }
        }

        await this.speakSingleOs(next, gen);
      }
    } finally {
      if (prefetched) {
        const pending = prefetched;
        prefetched = null;
        void pending.promise
          .then((r) => {
            if (r) this.neuralEngine?.cleanupTempFile(r.fileUri);
          })
          .catch(() => undefined);
      }
      if (gen === this.generation) {
        this.setSpeaking(false);
      }
    }
  }

  private async sleepWithCancel(ms: number, gen: number): Promise<void> {
    if (gen !== this.generation || ms <= 0) return;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.cancelActiveUtterance === done) {
          this.cancelActiveUtterance = null;
        }
        resolve();
      };
      this.cancelActiveUtterance = done;
      const timer = setTimeout(done, ms);
    });
  }

  private async playWavFile(fileUri: string, durationSec: number, gen: number): Promise<void> {
    if (gen !== this.generation) return;
    await new Promise<void>((resolve) => {
      let settled = false;
      let player: AudioPlayer | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (this.cancelActiveUtterance === done) {
          this.cancelActiveUtterance = null;
        }
        try {
          player?.pause();
          player?.remove();
        } catch {
          // Ignore cleanup errors
        }
        resolve();
      };

      this.cancelActiveUtterance = done;
      const timeoutMs = Math.max(4000, Math.round(durationSec * 1000) + 3000);
      timer = setTimeout(done, timeoutMs);

      try {
        player = createAudioPlayer(fileUri, { updateInterval: 100 });
        player.addListener("playbackStatusUpdate", (status) => {
          if (status.didJustFinish) {
            done();
          }
        });
        player.play();
      } catch {
        done();
      }
    });
  }

  private async speakSingleOs(item: QueuedUtterance, gen: number): Promise<void> {
    if (gen !== this.generation) return;
    if (!this.voiceCache.has(item.language) && (Platform.OS !== "android" || !this.androidVoicesVerified)) {
      await this.checkVoiceReadiness();
    }
    if (gen !== this.generation) return;

    const pref = item.voiceOverride ?? this.getVoicePreference?.(item.language);
    const chosenOsId =
      pref?.engine === "os" && pref.voiceId ? pref.voiceId : this.voiceCache.get(item.language);

    const explicitVoice = resolveSpeechVoiceOption(
      Platform.OS,
      chosenOsId,
      this.androidVoicesVerified,
    );
    const bcp47 = BCP47_MAP[item.language];

    const speakAttempt = async (voiceOption?: string): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        let settled = false;
        let errored = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (hadError: boolean) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (this.cancelActiveUtterance === cancelHook) {
            this.cancelActiveUtterance = null;
          }
          resolve(hadError);
        };
        const cancelHook = () => finish(false);
        this.cancelActiveUtterance = cancelHook;

        const fallbackMs = Math.max(8_000, Math.min(45_000, item.text.length * 180));
        timer = setTimeout(() => finish(false), fallbackMs);

        try {
          const speechOpts: Speech.SpeechOptions = {
            language: bcp47,
            rate: item.rate,
            pitch: 1.0,
            onDone: () => finish(errored),
            onStopped: () => finish(false),
            onError: () => {
              errored = true;
              finish(true);
            },
          };
          if (voiceOption) {
            speechOpts.voice = voiceOption;
          }
          Speech.speak(item.text, speechOpts);
        } catch {
          finish(true);
        }
      });

    const failed = await speakAttempt(explicitVoice);
    if (failed && explicitVoice && Platform.OS === "android" && gen === this.generation) {
      this.androidVoicesVerified = false;
      await speakAttempt(undefined);
    }
  }
}
