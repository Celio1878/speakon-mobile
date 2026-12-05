import { Directory, File, Paths } from "expo-file-system";
import { initWhisperVad, type WhisperVadContext } from "whisper.rn/index";
import { concatInt16Chunks, decodeBase64Pcm16, encodePcm16ToWav, pcmBytesDurationSec } from "@/audio/wavEncoder";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

const PRE_ROLL_MAX_FRAMES = 10;
const SILENCE_COMMIT_MS = 650;
const MIN_UTTERANCE_SAMPLES = 4800; // 300ms @ 16kHz
const VAD_WINDOW_SAMPLES = 5120; // 320ms analysis window @ 16kHz

function rmsLevel(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const norm = samples[i] / 32768;
    sumSq += norm * norm;
  }
  return Math.sqrt(sumSq / samples.length);
}

export interface VadSessionCallbacks {
  onSpeechStart?: () => void;
  onUtteranceReady: (wavUri: string, durationSec: number) => void;
  onStateLabel?: (status: "listening" | "speaking") => void;
  onError?: (message: string) => void;
}

/**
 * Hands-Free 16 kHz PCM Voice Activity Detection session using Silero VAD (`whisper.rn`)
 * with bounded 10-frame pre-roll, 650ms silence commit, and RMS fallback.
 */
export class OnDeviceVadSession {
  private vadCtx: WhisperVadContext | null = null;
  private loadedVadPath: string | null = null;
  private active = false;
  private inSpeech = false;
  private lastSpeechAt = 0;
  private preRoll: Int16Array[] = [];
  private speechChunks: Int16Array[] = [];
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

  start(callbacks: VadSessionCallbacks): void {
    this.callbacks = callbacks;
    this.active = true;
    this.inSpeech = false;
    this.lastSpeechAt = 0;
    this.preRoll = [];
    this.speechChunks = [];
    this.pendingAnalysis = [];
    this.pendingSampleCount = 0;
    this.callbacks.onStateLabel?.("listening");
  }

  stop(): void {
    this.active = false;
    this.inSpeech = false;
    this.preRoll = [];
    this.speechChunks = [];
    this.pendingAnalysis = [];
    this.pendingSampleCount = 0;
  }

  feedPcmChunk(data: string | Float32Array | Int16Array): void {
    if (!this.active) return;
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

    this.pendingAnalysis.push(pcm);
    this.pendingSampleCount += pcm.length;

    if (this.inSpeech) {
      this.speechChunks.push(pcm);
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

  private async evaluateWindow(windowPcm: Int16Array): Promise<void> {
    if (!this.active) return;
    this.analyzing = true;
    try {
      let hasSpeech = false;
      if (this.vadCtx) {
        const copy = new Uint8Array(windowPcm.buffer, windowPcm.byteOffset, windowPcm.byteLength).slice();
        const segs = await this.vadCtx.detectSpeechData(copy.buffer, {
          threshold: 0.5,
          minSpeechDurationMs: 120,
          minSilenceDurationMs: 100,
        });
        hasSpeech = segs.length > 0;
      } else {
        hasSpeech = rmsLevel(windowPcm) >= 0.02;
      }

      if (!this.active) return;
      const now = Date.now();
      if (hasSpeech) {
        this.lastSpeechAt = now;
        if (!this.inSpeech) {
          this.inSpeech = true;
          this.speechChunks = [...this.preRoll];
          this.preRoll = [];
          this.callbacks?.onSpeechStart?.();
          this.callbacks?.onStateLabel?.("speaking");
        }
      } else if (this.inSpeech && now - this.lastSpeechAt >= SILENCE_COMMIT_MS) {
        this.inSpeech = false;
        const merged = concatInt16Chunks(this.speechChunks);
        this.speechChunks = [];
        this.callbacks?.onStateLabel?.("listening");
        if (merged.length >= MIN_UTTERANCE_SAMPLES) {
          const wavBytes = encodePcm16ToWav(merged, 16000);
          const dir = new Directory(Paths.cache, "speakon-vad");
          if (!dir.exists) dir.create({ idempotent: true });
          const outFile = new File(dir, `vad-${Date.now()}.wav`);
          outFile.write(wavBytes);
          const sec = pcmBytesDurationSec(merged.byteLength, 16000);
          this.callbacks?.onUtteranceReady(outFile.uri, sec);
        }
      }
    } catch (err) {
      this.callbacks?.onError?.(err instanceof Error ? err.message : "VAD processing failed");
    } finally {
      this.analyzing = false;
    }
  }
}
