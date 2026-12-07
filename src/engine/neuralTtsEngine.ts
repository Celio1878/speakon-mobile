import { Directory, File, Paths } from "expo-file-system";
import { Platform, TurboModuleRegistry } from "react-native";
import type { TtsEngine } from "react-native-sherpa-onnx/tts";
import { encodePcm16ToWav } from "@/audio/wavEncoder";
import type { NeuralVoiceEngineType } from "@/types/domain";

const TTS_TEMP_DIR_NAME = "speakon-tts";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

function getTempAudioDir(): Directory {
  const dir = new Directory(Paths.cache, TTS_TEMP_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function floatSamplesToInt16(samples: number[]): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i] || 0));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

/**
 * Serialized on-device neural TTS synthesis wrapper backed by `react-native-sherpa-onnx`
 * (Kokoro-82M & Piper VITS). Dynamically guards native availability so unit tests and
 * non-rebuilt clients degrade seamlessly to ranked OS Enhanced voices.
 */
export class NeuralTtsEngine {
  private engine: TtsEngine | null = null;
  private loadedPackId: string | null = null;
  private loadedDirUri: string | null = null;
  private mutex: Promise<void> = Promise.resolve();
  private counter = 0;

  isNativeSupported(): boolean {
    if (Platform.OS !== "android" && Platform.OS !== "ios") {
      return false;
    }
    return TurboModuleRegistry.get("SherpaOnnx") != null;
  }

  getLoadedPackId(): string | null {
    return this.loadedPackId;
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(fn, fn);
    this.mutex = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async unload(): Promise<void> {
    return this.runSerialized(async () => {
      if (this.engine) {
        try {
          await this.engine.destroy();
        } catch {
          // Ignore destroy failure
        }
        this.engine = null;
        this.loadedPackId = null;
        this.loadedDirUri = null;
      }
    });
  }

  async unloadIfMatching(packId: string): Promise<void> {
    if (this.loadedPackId === packId) {
      await this.unload();
    }
  }

  private async ensureLoadedLocked(
    packId: string,
    dirUri: string,
    engineType: NeuralVoiceEngineType,
  ): Promise<TtsEngine> {
    if (this.engine && this.loadedPackId === packId && this.loadedDirUri === dirUri) {
      return this.engine;
    }
    if (this.engine) {
      try {
        await this.engine.destroy();
      } catch {
        // Ignore stale instance cleanup
      }
      this.engine = null;
      this.loadedPackId = null;
      this.loadedDirUri = null;
    }

    if (!this.isNativeSupported()) {
      throw new Error("Sherpa-ONNX native module is unavailable on this runtime.");
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpaTts = require("react-native-sherpa-onnx/tts") as typeof import("react-native-sherpa-onnx/tts");
    const threads = Platform.OS === "android" ? 2 : 4;
    const modelType = engineType === "kokoro" ? "kokoro" : "vits";

    const instance = await sherpaTts.createTTS({
      modelPath: { type: "file", path: toNativePath(dirUri) },
      modelType,
      numThreads: threads,
      silenceScale: 0.25,
    });

    this.engine = instance;
    this.loadedPackId = packId;
    this.loadedDirUri = dirUri;
    return instance;
  }

  async synthesizeToWavFile(params: {
    packId: string;
    dirUri: string;
    engineType: NeuralVoiceEngineType;
    text: string;
    speakerId?: number;
    speed?: number;
  }): Promise<{ fileUri: string; durationSec: number }> {
    return this.runSerialized(async () => {
      const tts = await this.ensureLoadedLocked(params.packId, params.dirUri, params.engineType);
      const safeSpeed = Math.max(0.65, Math.min(1.5, params.speed ?? 1.0));
      const audio = await tts.generateSpeech(params.text, {
        sid: params.speakerId ?? 0,
        speed: safeSpeed,
      });

      if (!audio?.samples?.length) {
        throw new Error("Neural TTS produced empty waveform.");
      }

      const pcm16 = floatSamplesToInt16(audio.samples);
      const sampleRate = audio.sampleRate > 0 ? audio.sampleRate : 24000;
      const wavBytes = encodePcm16ToWav(pcm16, sampleRate);

      const dir = getTempAudioDir();
      this.counter += 1;
      const outFile = new File(dir, `tts-${Date.now()}-${this.counter}.wav`);
      outFile.write(wavBytes);

      return {
        fileUri: outFile.uri,
        durationSec: Math.max(0.2, pcm16.length / sampleRate),
      };
    });
  }

  cleanupTempFile(fileUri: string): void {
    try {
      const f = new File(fileUri);
      if (f.exists) f.delete();
    } catch {
      // Ignore cleanup failures
    }
  }
}
