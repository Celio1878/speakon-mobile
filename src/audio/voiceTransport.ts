import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import type { PronunciationResult } from "@/api/client";

export interface MobileWsTutorReply {
  reply: string;
  translation: string;
  pinyin?: string | null;
  hanzi?: string | null;
  corrections: Array<{
    original: string;
    corrected: string;
    explanation: string;
    category: string;
  }>;
  suggested_followups: string[];
}

export interface MobileVoiceWsEvents {
  onReady?: () => void;
  onSttFinal?: (text: string, pronunciation: PronunciationResult) => void;
  onLlmReply?: (reply: MobileWsTutorReply) => void;
  onTurnDone?: (turnId: string) => void;
  onCancelled?: () => void;
  onPlaybackChange?: (isPlaying: boolean) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}

interface WsIncomingControl {
  type?: string;
  text?: string;
  pronunciation?: PronunciationResult;
  reply?: MobileWsTutorReply;
  turn_id?: string;
  detail?: string;
}

export async function configureMobileAudioRouting(params: {
  allowsRecording: boolean;
  useEarpiece: boolean;
}): Promise<void> {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: params.allowsRecording,
    interruptionMode: "doNotMix",
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: params.useEarpiece,
  });
}

/** Decode base64 PCM string from native `@siteed/audio-studio` chunks into raw `ArrayBuffer`. */
export function decodeBase64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = globalThis.atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Sequential native file playback queue using `expo-audio` with barge-in cancellation.
 */
export class MobileAudioPlaybackQueue {
  private queue: string[] = [];
  private playing = false;
  private activePlayer: AudioPlayer | null = null;
  private onStateChange?: (isPlaying: boolean) => void;

  constructor(onStateChange?: (isPlaying: boolean) => void) {
    this.onStateChange = onStateChange;
  }

  enqueueUri(uri: string): void {
    this.queue.push(uri);
    if (!this.playing) {
      void this.drain();
    }
  }

  async enqueueWavBytes(wavBuffer: ArrayBuffer): Promise<void> {
    const dir = new Directory(Paths.cache, "speakon-tts");
    if (!dir.exists) {
      dir.create({ idempotent: true });
    }
    const target = new File(dir, `chunk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);
    target.write(new Uint8Array(wavBuffer));
    this.enqueueUri(target.uri);
  }

  private async drain(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    this.onStateChange?.(true);
    try {
      while (this.queue.length > 0 && this.playing) {
        const uri = this.queue.shift();
        if (!uri) continue;
        await new Promise<void>((resolve) => {
          const player = createAudioPlayer(uri, { updateInterval: 150 });
          this.activePlayer = player;
          const sub = player.addListener("playbackStatusUpdate", (status) => {
            if (status.didJustFinish || !this.playing) {
              sub.remove();
              try {
                player.remove();
              } catch {
                // Player already released.
              }
              if (this.activePlayer === player) {
                this.activePlayer = null;
              }
              resolve();
            }
          });
          player.play();
        });
      }
    } finally {
      this.playing = false;
      this.activePlayer = null;
      this.onStateChange?.(false);
    }
  }

  stopAll(): void {
    this.queue = [];
    this.playing = false;
    if (this.activePlayer) {
      try {
        this.activePlayer.pause();
        this.activePlayer.remove();
      } catch {
        // Ignore cleanup race.
      }
      this.activePlayer = null;
    }
    this.onStateChange?.(false);
  }
}

/**
 * Full-duplex mobile WebSocket client streaming 16 kHz Int16 PCM to `/ws/sessions/{id}/voice`.
 */
export class MobileVoiceWsClient {
  private ws: WebSocket;
  private queue: MobileAudioPlaybackQueue;

  constructor(params: {
    wsUrl: string;
    token: string;
    deviceHeader: string | null;
    events: MobileVoiceWsEvents;
  }) {
    this.queue = new MobileAudioPlaybackQueue(params.events.onPlaybackChange);
    this.ws = new WebSocket(params.wsUrl);
    this.ws.binaryType = "arraybuffer";

    this.ws.onopen = () => {
      const payload: Record<string, unknown> = {
        type: "auth",
        token: params.token,
        hands_free: true,
      };
      if (params.deviceHeader) {
        payload.device = params.deviceHeader;
      }
      this.ws.send(JSON.stringify(payload));
    };

    this.ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        void this.queue.enqueueWavBytes(ev.data);
        return;
      }
      if (typeof ev.data !== "string") return;
      try {
        const msg = JSON.parse(ev.data) as WsIncomingControl;
        if (msg.type === "ready") {
          params.events.onReady?.();
        } else if (msg.type === "stt.final" && msg.text && msg.pronunciation) {
          params.events.onSttFinal?.(msg.text, msg.pronunciation);
        } else if (msg.type === "llm.reply" && msg.reply) {
          params.events.onLlmReply?.(msg.reply);
        } else if (msg.type === "turn.done" && msg.turn_id) {
          params.events.onTurnDone?.(msg.turn_id);
        } else if (msg.type === "cancelled") {
          this.queue.stopAll();
          params.events.onCancelled?.();
        } else if (msg.type === "error") {
          params.events.onError?.(msg.detail ?? "Voice WebSocket error");
        }
      } catch {
        // Ignore malformed frame.
      }
    };

    this.ws.onerror = () => {
      params.events.onError?.("Voice WebSocket connection failed");
    };

    this.ws.onclose = () => {
      params.events.onClose?.();
    };
  }

  sendPcmChunk(data: string | Float32Array | Int16Array): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    if (typeof data === "string") {
      this.ws.send(decodeBase64ToArrayBuffer(data));
      return;
    }
    if (data instanceof Int16Array) {
      this.ws.send(new Int16Array(data).buffer);
      return;
    }
    const pcm = new Int16Array(data.length);
    for (let i = 0; i < data.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, data[i]));
      pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    this.ws.send(pcm.buffer);
  }

  sendCancel(): void {
    this.queue.stopAll();
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "cancel" }));
    }
  }

  stopAudioOnly(): void {
    this.queue.stopAll();
  }

  close(): void {
    this.queue.stopAll();
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close();
    }
  }
}

/** Download authenticated server WAV clip into cache directory for `expo-audio` playback. */
export async function downloadAuthenticatedClip(params: {
  baseUrl: string;
  audioPath: string;
  headers: Record<string, string>;
}): Promise<string> {
  const cleanPath = params.audioPath.startsWith("/") ? params.audioPath : `/${params.audioPath}`;
  const dir = new Directory(Paths.cache, "speakon-replay");
  if (!dir.exists) {
    dir.create({ idempotent: true });
  }
  const dest = new File(dir, `${cleanPath.split("/").pop() ?? Date.now()}.wav`);
  const downloaded = await File.downloadFileAsync(`${params.baseUrl}${cleanPath}`, dest, {
    headers: params.headers,
    idempotent: true,
  });
  return downloaded.uri;
}
