import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { BCP47_MAP, resolveSpeechVoiceOption, splitTtsChunks } from "@/engine/ttsPure";
import { SPEAKON_LANGUAGES, type SpeakOnLangCode } from "@/lib/languages";

export interface VoiceReadinessEntry {
  code: SpeakOnLangCode;
  bcp47: string;
  available: boolean;
  voiceCount: number;
  selectedVoiceId?: string;
}

interface QueuedUtterance {
  text: string;
  language: SpeakOnLangCode;
  rate: number;
}

/**
 * Offline OS Text-to-Speech queue powered by `expo-speech` across all 7 SpeakOn languages.
 */
export class OnDeviceTtsService {
  private queue: QueuedUtterance[] = [];
  private speaking = false;
  private generation = 0;
  private cancelActiveUtterance: (() => void) | null = null;
  private listeners = new Set<(speaking: boolean) => void>();
  private voiceCache = new Map<SpeakOnLangCode, string>();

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
    } catch {
      voices = [];
    }
    const out: VoiceReadinessEntry[] = [];
    for (const meta of SPEAKON_LANGUAGES) {
      const targetTag = BCP47_MAP[meta.code];
      const prefix = meta.code.toLowerCase();
      const matching = voices.filter((v) => v?.language?.toLowerCase().startsWith(prefix));
      const exact =
        matching.find((v) => v?.language?.toLowerCase() === targetTag.toLowerCase()) ?? matching[0];
      if (Platform.OS !== "android" && exact?.identifier) {
        this.voiceCache.set(meta.code, exact.identifier);
      }
      out.push({
        code: meta.code,
        bcp47: targetTag,
        available: matching.length > 0,
        voiceCount: matching.length,
        selectedVoiceId: exact?.identifier,
      });
    }
    return out;
  }

  speak(text: string, options?: { language?: SpeakOnLangCode; rate?: number; interrupt?: boolean }): void {
    const chunks = splitTtsChunks(text);
    if (chunks.length === 0) return;
    if (options?.interrupt) {
      this.stop();
    }
    const language = options?.language ?? "en";
    const rate = Math.max(0.6, Math.min(1.5, options?.rate ?? 1.0));
    for (const chunk of chunks) {
      this.queue.push({ text: chunk, language, rate });
    }
    if (!this.speaking) {
      void this.drain(this.generation);
    }
  }

  enqueue(text: string, options?: { language?: SpeakOnLangCode; rate?: number }): void {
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

  private async drain(gen: number): Promise<void> {
    if (this.speaking || gen !== this.generation) return;
    this.setSpeaking(true);
    try {
      while (this.queue.length > 0 && gen === this.generation) {
        const next = this.queue.shift();
        if (!next) continue;
        await this.speakSingle(next, gen);
      }
    } finally {
      if (gen === this.generation) {
        this.setSpeaking(false);
      }
    }
  }

  private async speakSingle(item: QueuedUtterance, gen: number): Promise<void> {
    if (gen !== this.generation) return;
    if (Platform.OS !== "android" && !this.voiceCache.has(item.language)) {
      await this.checkVoiceReadiness();
    }
    if (gen !== this.generation) return;
    const voice = resolveSpeechVoiceOption(Platform.OS, this.voiceCache.get(item.language));
    const bcp47 = BCP47_MAP[item.language];

    await new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (this.cancelActiveUtterance === done) {
          this.cancelActiveUtterance = null;
        }
        resolve();
      };
      this.cancelActiveUtterance = done;
      const fallbackMs = Math.max(8_000, Math.min(45_000, item.text.length * 180));
      timer = setTimeout(done, fallbackMs);

      try {
        const speechOpts: Speech.SpeechOptions = {
          language: bcp47,
          rate: item.rate,
          pitch: 1.0,
          onDone: done,
          onStopped: done,
          onError: done,
        };
        if (voice) {
          speechOpts.voice = voice;
        }
        Speech.speak(item.text, speechOpts);
      } catch {
        done();
      }
    });
  }
}
