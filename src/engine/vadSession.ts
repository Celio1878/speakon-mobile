import { Directory, File, Paths } from "expo-file-system";
import { initWhisperVad, type WhisperVadContext } from "whisper.rn/index";
import {
  concatInt16Chunks,
  decodeBase64Pcm16,
  encodePcm16ToWav,
  pcmBytesDurationSec,
} from "@/audio/wavEncoder";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

const PRE_ROLL_MAX_FRAMES = 8;
const SILENCE_COMMIT_MS = 550;
const MIN_UTTERANCE_SAMPLES = 4800; // 300ms @ 16kHz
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
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

/**
 * Half-duplex 16 kHz PCM Voice Activity Detection session using Silero VAD (`whisper.rn`)
 * with bounded pre-roll, 550ms silence commit, 20s safety cap, and in-memory PCM handoff.
 */
export class OnDeviceVadSession {
  private vadCtx: WhisperVadContext | null = null;
  private loadedVadPath: string | null = null;
  private active = false;
  private muted = false;
  private muteUntilTs = 0;
  private inSpeech = false;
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

  private resetBuffers(): void {
    this.inSpeech = false;
    this.lastSpeechAt = 0;
    this.preRoll = [];
    this.speechChunks = [];
    this.speechSampleCount = 0;
    this.pendingAnalysis = [];
    this.pendingSampleCount = 0;
  }

  start(callbacks: VadSessionCallbacks): void {
    this.callbacks = callbacks;
    this.active = true;
    this.muted = false;
    this.muteUntilTs = 0;
    this.resetBuffers();
    this.callbacks.onStateLabel?.("listening");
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
    const merged = concatInt16Chunks(this.speechChunks);
    this.speechChunks = [];
    this.speechSampleCount = 0;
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
      if (this.vadCtx) {
        const copy = new Uint8Array(
          windowPcm.buffer,
          windowPcm.byteOffset,
          windowPcm.byteLength,
        ).slice();
        const segs = await this.vadCtx.detectSpeechData(copy.buffer, {
          threshold: 0.5,
          minSpeechDurationMs: 120,
          minSilenceDurationMs: 100,
        });
        hasSpeech = segs.length > 0;
      } else {
        hasSpeech = rmsLevel(windowPcm) >= 0.02;
      }

      if (!this.active || this.muted || Date.now() < this.muteUntilTs) return;
      const now = Date.now();
      if (hasSpeech) {
        this.lastSpeechAt = now;
        if (!this.inSpeech) {
          this.inSpeech = true;
          this.speechChunks = [...this.preRoll];
          this.speechSampleCount = this.speechChunks.reduce((sum, c) => sum + c.length, 0);
          this.preRoll = [];
          this.callbacks?.onSpeechStart?.();
          this.callbacks?.onStateLabel?.("speaking");
        } else if (this.speechSampleCount >= MAX_UTTERANCE_SAMPLES) {
          this.commitCurrentUtterance();
        }
      } else if (this.inSpeech && now - this.lastSpeechAt >= SILENCE_COMMIT_MS) {
        this.commitCurrentUtterance();
      }
    } catch (err) {
      this.callbacks?.onError?.(err instanceof Error ? err.message : "VAD processing failed");
    } finally {
      this.analyzing = false;
    }
  }
}
