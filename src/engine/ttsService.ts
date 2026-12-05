import * as Speech from "expo-speech";
import { SPEAKON_LANGUAGES, type SpeakOnLangCode } from "@/lib/languages";

const BCP47_MAP: Record<SpeakOnLangCode, string> = {
  en: "en-US",
  es: "es-ES",
  zh: "zh-CN",
  pt: "pt-BR",
  de: "de-DE",
  it: "it-IT",
  fr: "fr-FR",
};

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
    const voices = await Speech.getAvailableVoicesAsync();
    const out: VoiceReadinessEntry[] = [];
    for (const meta of SPEAKON_LANGUAGES) {
      const targetTag = BCP47_MAP[meta.code];
      const prefix = meta.code.toLowerCase();
      const matching = voices.filter((v) => v.language?.toLowerCase().startsWith(prefix));
      const exact =
        matching.find((v) => v.language?.toLowerCase() === targetTag.toLowerCase()) ?? matching[0];
      if (exact?.identifier) {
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
    const clean = text.trim();
    if (!clean) return;
    if (options?.interrupt) {
      this.stop();
    }
    this.queue.push({
      text: clean,
      language: options?.language ?? "en",
      rate: Math.max(0.6, Math.min(1.5, options?.rate ?? 1.0)),
    });
    if (!this.speaking) {
      void this.drain();
    }
  }

  stop(): void {
    this.queue = [];
    try {
      void Speech.stop();
    } catch {
      // Ignore native stop errors when idle.
    }
    this.setSpeaking(false);
  }

  private async drain(): Promise<void> {
    if (this.speaking) return;
    this.setSpeaking(true);
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift();
        if (!next) continue;
        await this.speakSingle(next);
      }
    } finally {
      this.setSpeaking(false);
    }
  }

  private async speakSingle(item: QueuedUtterance): Promise<void> {
    if (!this.voiceCache.has(item.language)) {
      try {
        await this.checkVoiceReadiness();
      } catch {
        // Proceed with language tag fallback.
      }
    }
    const voice = this.voiceCache.get(item.language);
    const bcp47 = BCP47_MAP[item.language];

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      Speech.speak(item.text, {
        language: bcp47,
        voice,
        rate: item.rate,
        pitch: 1.0,
        onDone: done,
        onStopped: done,
        onError: done,
      });
    });
  }
}
