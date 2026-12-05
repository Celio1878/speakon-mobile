import { Platform } from "react-native";
import { initWhisper, type TranscribeResult, type WhisperContext } from "whisper.rn/index";
import { computePronunciationScore, type WhisperTokenInput, whisperTokensToWords } from "@/engine/pronunciation";
import type { SpeakOnLangCode } from "@/lib/languages";
import type { PronunciationResult } from "@/types/domain";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

export interface SttTranscriptOutput {
  text: string;
  durationSec: number;
  pronunciation: PronunciationResult;
}

function buildWordsFromWhisperResult(res: TranscribeResult): ReturnType<typeof whisperTokensToWords> {
  const tokenInputs: WhisperTokenInput[] = [];
  for (const seg of res.segments ?? []) {
    const maybeTokens = (seg as { tokens?: WhisperTokenInput[] }).tokens;
    if (Array.isArray(maybeTokens) && maybeTokens.length > 0) {
      tokenInputs.push(...maybeTokens);
    } else if (seg.text?.trim()) {
      // whisper.rn v0.7 returns segment text & t0/t1 bounds cleanly; split into word spans across segment.
      const words = seg.text.trim().split(/\s+/).filter(Boolean);
      const segSpan = Math.max(10, seg.t1 - seg.t0);
      const step = words.length > 0 ? segSpan / words.length : segSpan;
      words.forEach((word: string, idx: number) => {
        tokenInputs.push({
          text: idx === 0 ? ` ${word}` : ` ${word}`,
          t0: Math.round(seg.t0 + idx * step),
          t1: Math.round(seg.t0 + (idx + 1) * step),
          p: 0.88,
        });
      });
    }
  }
  return whisperTokensToWords(tokenInputs);
}

/**
 * On-device Speech-to-Text engine powered by `whisper.rn` (`whisper.cpp` + JSI).
 */
export class OnDeviceSttEngine {
  private ctx: WhisperContext | null = null;
  private loadedPath: string | null = null;

  isLoaded(): boolean {
    return this.ctx !== null;
  }

  getLoadedPath(): string | null {
    return this.loadedPath;
  }

  async loadModel(fileUri: string): Promise<void> {
    const cleanPath = toNativePath(fileUri);
    if (this.ctx && this.loadedPath === cleanPath) return;
    if (this.ctx) {
      await this.ctx.release();
      this.ctx = null;
      this.loadedPath = null;
    }
    this.ctx = await initWhisper({
      filePath: cleanPath,
      useGpu: Platform.OS === "ios",
    });
    this.loadedPath = cleanPath;
  }

  async unload(): Promise<void> {
    if (this.ctx) {
      await this.ctx.release();
      this.ctx = null;
      this.loadedPath = null;
    }
  }

  async transcribeFile(
    wavFileUri: string,
    languageHint: SpeakOnLangCode,
    durationHintSec = 0,
    maxThreads = 4,
  ): Promise<SttTranscriptOutput> {
    if (!this.ctx) {
      throw new Error("On-device Whisper model is not loaded. Download a model in Model Manager first.");
    }
    const cleanWav = toNativePath(wavFileUri);
    const { promise } = this.ctx.transcribe(cleanWav, {
      language: languageHint,
      tokenTimestamps: true,
      maxThreads,
    });
    const res = await promise;
    const text = (res.result ?? "").trim();
    const lastSeg = res.segments?.[res.segments.length - 1];
    const segDurationSec = lastSeg ? Math.round((lastSeg.t1 / 100) * 100) / 100 : 0;
    const durationSec = Math.max(durationHintSec, segDurationSec);
    const words = buildWordsFromWhisperResult(res);
    const pronunciation = computePronunciationScore(text, words);

    return { text, durationSec, pronunciation };
  }
}
