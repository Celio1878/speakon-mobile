import { Directory, File, Paths } from "expo-file-system";
import { initWhisperVad, type WhisperVadContext } from "whisper.rn/index";
import {
  concatInt16Chunks,
  decodeBase64Pcm16,
  encodePcm16ToWav,
  pcmBytesDurationSec,
} from "@/audio/wavEncoder";

import {
  SILERO_CONTINUE_THRESHOLD,
  SILERO_ENTRY_THRESHOLD,
  type VadPatiencePreset,
  computeEffectiveSilenceMs,
  computeSilenceProgress,
} from "@/engine/vadPure";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

const PRE_ROLL_MAX_FRAMES = 12;
const MIN_UTTERANCE_SAMPLES = 6400; // 400ms @ 16kHz
const VAD_WINDOW_SAMPLES = 4096; // 256ms analysis window @ 16kHz
const MAX_UTTERANCE_SAMPLES = 16000 * 20; // 20s hard cap

function rmsLevel(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const norm = samples[i] / 32768;
    sumSq += norm * norm;
  }
  return Math.sqrt(sumSq / samples.length);
}

export interface VadUtterancePayload {
  pcm16: Int16Array;
  durationSec: number;
  saveWavFile: () => string;
}

export function computePcmRms(data: string | Float32Array | Int16Array): number {
  let pcm: Int16Array;
  if (typeof data === "string") {
    pcm = decodeBase64Pcm16(data);
  } else if (data instanceof Int16Array) {
    pcm = data;
  } else {
    if (data.length === 0) return 0;
    let sumSq = 0;
    for (let i = 0; i < data.length; i += 1) {
      sumSq += data[i] * data[i];
    }
    return Math.sqrt(sumSq / data.length);
  }
  return rmsLevel(pcm);
}

export interface VadSessionCallbacks {
  onSpeechStart?: () => void;
  onUtteranceReady: (utterance: VadUtterancePayload) => void;
  onStateLabel?: (status: "listening" | "speaking" | "paused") => void;
  onSilenceProgress?: (progress: number, remainingMs: number) => void;
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

/**
 * Half-duplex 16 kHz PCM Voice Activity Detection session using Silero VAD (`whisper.rn`)
 * with adaptive learner patience, hysteresis, 20s safety cap, and manual Send Now commit.
 */
export class OnDeviceVadSession {
  private vadCtx: WhisperVadContext | null = null;
  private loadedVadPath: string | null = null;
  private active = false;
  private muted = false;
  private muteUntilTs = 0;
  private patience: VadPatiencePreset = "natural";
  private inSpeech = false;
  private speechStartedAt = 0;
  private lastSpeechAt = 0;
  private preRoll: Int16Array[] = [];
  private speechChunks: Int16Array[] = [];
  private speechSampleCount = 0;
  private pendingAnalysis: Int16Array[] = [];
  private pendingSampleCount = 0;
  private analyzing = false;
  private callbacks: VadSessionCallbacks | null = null;

  async loadVad(fileUri: string | null): Promise<void> {
    if (!fileUri) return;
    const clean = toNativePath(fileUri);
    if (this.vadCtx && this.loadedVadPath === clean) return;
    if (this.vadCtx) {
      await this.vadCtx.release();
      this.vadCtx = null;
      this.loadedVadPath = null;
    }
    this.vadCtx = await initWhisperVad({
      filePath: clean,
      useGpu: false,
      nThreads: 1,
    });
    this.loadedVadPath = clean;
  }

  async unload(): Promise<void> {
    this.stop();
    if (this.vadCtx) {
      await this.vadCtx.release();
      this.vadCtx = null;
      this.loadedVadPath = null;
    }
  }

  isMuted(): boolean {
    return this.muted || Date.now() < this.muteUntilTs;
  }

  setMuted(muted: boolean, cooldownMs = 450): void {
    if (muted) {
      this.muted = true;
      this.resetBuffers();
      if (this.active) {
        this.callbacks?.onStateLabel?.("paused");
      }
      return;
    }
    this.muted = false;
    this.muteUntilTs = Date.now() + Math.max(0, cooldownMs);
    this.resetBuffers();
    if (this.active) {
      this.callbacks?.onStateLabel?.("listening");
    }
  }

  setPatience(preset: VadPatiencePreset): void {
    this.patience = preset;
  }

  private resetBuffers(): void {
    this.inSpeech = false;
    this.speechStartedAt = 0;
    this.lastSpeechAt = 0;
    this.preRoll = [];
    this.speechChunks = [];
    this.speechSampleCount = 0;
    this.pendingAnalysis = [];
    this.pendingSampleCount = 0;
    this.callbacks?.onSilenceProgress?.(0, 0);
  }

  start(callbacks: VadSessionCallbacks, patience: VadPatiencePreset = "natural"): void {
    this.callbacks = callbacks;
    this.patience = patience;
    this.active = true;
    this.muted = false;
    this.muteUntilTs = 0;
    this.resetBuffers();
    this.callbacks.onStateLabel?.("listening");
  }

  forceCommit(): boolean {
    if (!this.active || !this.inSpeech || this.speechSampleCount < MIN_UTTERANCE_SAMPLES) {
      return false;
    }
    this.commitCurrentUtterance();
    return true;
  }

  stop(): void {
    this.active = false;
    this.muted = false;
    this.muteUntilTs = 0;
    this.resetBuffers();
  }

  feedPcmChunk(data: string | Float32Array | Int16Array): void {
    if (!this.active || this.muted || Date.now() < this.muteUntilTs) return;

    let pcm: Int16Array;
    if (typeof data === "string") {
      pcm = decodeBase64Pcm16(data);
    } else if (data instanceof Int16Array) {
      pcm = data;
    } else {
      pcm = new Int16Array(data.length);
      for (let i = 0; i < data.length; i += 1) {
        const clamped = Math.max(-1, Math.min(1, data[i]));
        pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      }
    }
    if (pcm.length === 0) return;

    const normalizedLevel = Math.min(1, rmsLevel(pcm) * 5.5);
    this.callbacks?.onLevel?.(normalizedLevel);

    this.pendingAnalysis.push(pcm);
    this.pendingSampleCount += pcm.length;

    if (this.inSpeech) {
      this.speechChunks.push(pcm);
      this.speechSampleCount += pcm.length;
    } else {
      this.preRoll.push(pcm);
      if (this.preRoll.length > PRE_ROLL_MAX_FRAMES) {
        this.preRoll.shift();
      }
    }

    if (this.pendingSampleCount >= VAD_WINDOW_SAMPLES && !this.analyzing) {
      const windowPcm = concatInt16Chunks(this.pendingAnalysis);
      this.pendingAnalysis = [];
      this.pendingSampleCount = 0;
      void this.evaluateWindow(windowPcm);
    }
  }

  private commitCurrentUtterance(): void {
    this.inSpeech = false;
    this.speechStartedAt = 0;
    this.lastSpeechAt = 0;
    const merged = concatInt16Chunks(this.speechChunks);
    this.speechChunks = [];
    this.speechSampleCount = 0;
    this.callbacks?.onSilenceProgress?.(0, 0);
    this.callbacks?.onStateLabel?.("listening");
    if (merged.length >= MIN_UTTERANCE_SAMPLES) {
      const durationSec = pcmBytesDurationSec(merged.byteLength, 16000);
      let cachedUri: string | null = null;
      const saveWavFile = (): string => {
        if (cachedUri) return cachedUri;
        const wavBytes = encodePcm16ToWav(merged, 16000);
        const dir = new Directory(Paths.cache, "speakon-vad");
        if (!dir.exists) dir.create({ idempotent: true });
        const outFile = new File(dir, `vad-${Date.now()}.wav`);
        outFile.write(wavBytes);
        cachedUri = outFile.uri;
        return cachedUri;
      };
      this.callbacks?.onUtteranceReady({
        pcm16: merged,
        durationSec,
        saveWavFile,
      });
    }
  }

  private async evaluateWindow(windowPcm: Int16Array): Promise<void> {
    if (!this.active || this.muted || Date.now() < this.muteUntilTs) return;
    this.analyzing = true;
    try {
      let hasSpeech = false;
      const threshold = this.inSpeech ? SILERO_CONTINUE_THRESHOLD : SILERO_ENTRY_THRESHOLD;
      if (this.vadCtx) {
        const copy = new Uint8Array(
          windowPcm.buffer,
          windowPcm.byteOffset,
          windowPcm.byteLength,
        ).slice();
        const segs = await this.vadCtx.detectSpeechData(copy.buffer, {
          threshold,
          minSpeechDurationMs: 120,
          minSilenceDurationMs: 100,
        });
        hasSpeech = segs.length > 0;
      } else {
        hasSpeech = rmsLevel(windowPcm) >= (this.inSpeech ? 0.015 : 0.02);
      }

      if (!this.active || this.muted || Date.now() < this.muteUntilTs) return;
      const now = Date.now();
      if (hasSpeech) {
        this.lastSpeechAt = now;
        this.callbacks?.onSilenceProgress?.(0, 0);
        if (!this.inSpeech) {
          this.inSpeech = true;
          this.speechStartedAt = now;
          this.speechChunks = [...this.preRoll];
          this.speechSampleCount = this.speechChunks.reduce((sum, c) => sum + c.length, 0);
          this.preRoll = [];
          this.callbacks?.onSpeechStart?.();
          this.callbacks?.onStateLabel?.("speaking");
        } else if (this.speechSampleCount >= MAX_UTTERANCE_SAMPLES) {
          this.commitCurrentUtterance();
        }
      } else if (this.inSpeech) {
        const spokenDurationMs = Math.max(0, this.lastSpeechAt - this.speechStartedAt);
        const targetSilenceMs = computeEffectiveSilenceMs(this.patience, spokenDurationMs);
        const silenceElapsed = now - this.lastSpeechAt;
        if (silenceElapsed >= targetSilenceMs) {
          this.commitCurrentUtterance();
        } else if (silenceElapsed >= 250) {
          this.callbacks?.onSilenceProgress?.(
            computeSilenceProgress(silenceElapsed, targetSilenceMs),
            Math.max(0, targetSilenceMs - silenceElapsed),
          );
        }
      }
    } catch (err) {
      this.callbacks?.onError?.(err instanceof Error ? err.message : "VAD processing failed");
    } finally {
      this.analyzing = false;
    }
  }
}
