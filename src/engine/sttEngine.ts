import { Platform } from "react-native";
import {
  initWhisper,
  type TranscribeFileOptions,
  type TranscribeResult,
  type WhisperContext,
} from "whisper.rn/index";
import {
  computePronunciationScore,
  type WhisperTokenInput,
  whisperTokensToWords,
} from "@/engine/pronunciation";
import { cleanWhisperTranscript } from "@/engine/speechGuards";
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
      const words = seg.text.trim().split(/\s+/).filter(Boolean);
      const segSpan = Math.max(10, seg.t1 - seg.t0);
      const step = words.length > 0 ? segSpan / words.length : segSpan;
      words.forEach((word: string) => {
        tokenInputs.push({
          text: ` ${word}`,
          t0: Math.round(seg.t0),
          t1: Math.round(seg.t0 + step),
          p: 0.88,
        });
      });
    }
  }
  return whisperTokensToWords(tokenInputs);
}

function buildFastTranscribeOptions(
  languageHint: SpeakOnLangCode,
  maxThreads: number,
): TranscribeFileOptions {
  return {
    language: languageHint,
    tokenTimestamps: false,
    bestOf: 1,
    temperature: 0,
    temperatureInc: 0,
    maxThreads: Math.min(4, Math.max(2, maxThreads)),
  };
}

function finalizeTranscription(
  res: TranscribeResult,
  durationHintSec: number,
): SttTranscriptOutput {
  const lastSeg = res.segments?.[res.segments.length - 1];
  const segDurationSec = lastSeg ? Math.round((lastSeg.t1 / 100) * 100) / 100 : 0;
  const durationSec = Math.max(durationHintSec, segDurationSec);
  const text = cleanWhisperTranscript(res.result ?? "", durationSec);

  if (!text) {
    return {
      text: "",
      durationSec,
      pronunciation: computePronunciationScore("", []),
    };
  }

  const words = buildWordsFromWhisperResult(res);
  const pronunciation = computePronunciationScore(text, words);
  return { text, durationSec, pronunciation };
}

/**
 * On-device Speech-to-Text engine powered by `whisper.rn` (`whisper.cpp` + JSI)
 * tuned for single-pass greedy decoding and zero-disk-I/O PCM transcription.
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
      useFlashAttn: Platform.OS === "ios",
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
    const { promise } = this.ctx.transcribe(
      cleanWav,
      buildFastTranscribeOptions(languageHint, maxThreads),
    );
    const res = await promise;
    return finalizeTranscription(res, durationHintSec);
  }

  async transcribePcm16(
    pcm16: Int16Array,
    languageHint: SpeakOnLangCode,
    durationHintSec = 0,
    maxThreads = 4,
  ): Promise<SttTranscriptOutput> {
    if (!this.ctx) {
      throw new Error("On-device Whisper model is not loaded. Download a model in Model Manager first.");
    }
    const copy = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength).slice();
    const { promise } = this.ctx.transcribeData(
      copy.buffer,
      buildFastTranscribeOptions(languageHint, maxThreads),
    );
    const res = await promise;
    return finalizeTranscription(res, durationHintSec);
  }
}
