import { initLlama, type LlamaContext } from "llama.rn";
import { Platform } from "react-native";
import type { CefrLevel, SpeakOnLangCode } from "@/lib/languages";
import { enrichMandarinReply } from "@/engine/pinyinEnricher";
import {
  COMPOSE_SCHEMA,
  DISSECT_SCHEMA,
  NUANCE_SCHEMA,
  STORY_SCHEMA,
  TUTOR_REPLY_SCHEMA,
  buildComposeMessages,
  buildDissectMessages,
  buildNuanceMessages,
  buildStoryMessages,
  buildTutorMessages,
  normalizeComposeResult,
  normalizeDissectResult,
  normalizeNuanceResult,
  normalizeStoryResult,
  normalizeTutorReply,
  type PromptChatMessage,
} from "@/engine/prompts";
import type {
  ComposeResult,
  DissectResult,
  GeneratedStory,
  NuanceResult,
  TutorReply,
} from "@/types/domain";

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

/**
 * Serialized on-device GGUF inference engine powered by `llama.rn` (`llama.cpp` + JSI)
 * with strict JSON Schema grammar sampling.
 */
export class OnDeviceLlmEngine {
  private ctx: LlamaContext | null = null;
  private loadedPath: string | null = null;
  private mutex: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(fn, fn);
    this.mutex = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  isLoaded(): boolean {
    return this.ctx !== null;
  }

  getLoadedPath(): string | null {
    return this.loadedPath;
  }

  async loadModel(fileUri: string, threads = 4): Promise<void> {
    const cleanPath = toNativePath(fileUri);
    return this.runSerialized(async () => {
      if (this.ctx && this.loadedPath === cleanPath) {
        return;
      }
      if (this.ctx) {
        await this.ctx.release();
        this.ctx = null;
        this.loadedPath = null;
      }
      this.ctx = await initLlama({
        model: cleanPath,
        n_ctx: 2048,
        n_threads: threads,
        n_gpu_layers: Platform.OS === "ios" ? 99 : 0,
        use_mmap: true,
        use_mlock: false,
      });
      this.loadedPath = cleanPath;
    });
  }

  async unload(): Promise<void> {
    return this.runSerialized(async () => {
      if (this.ctx) {
        await this.ctx.release();
        this.ctx = null;
        this.loadedPath = null;
      }
    });
  }

  private async runJsonCompletion(
    messages: PromptChatMessage[],
    schema: object,
    nPredict: number,
  ): Promise<string> {
    return this.runSerialized(async () => {
      if (!this.ctx) {
        throw new Error("On-device LLM is not loaded. Download a model in Model Manager first.");
      }
      const res = await this.ctx.completion({
        messages,
        n_predict: nPredict,
        temperature: 0.35,
        enable_thinking: false,
        response_format: {
          type: "json_schema",
          json_schema: {
            strict: true,
            schema,
          },
        },
      });
      return res.text ?? "";
    });
  }

  async generateTutorReply(params: {
    userText: string;
    targetLanguage: SpeakOnLangCode;
    nativeLanguage?: string;
    cefrLevel?: CefrLevel;
    topic?: string;
    roleplay?: string | null;
    history?: PromptChatMessage[];
    lowConfidenceWords?: string[] | null;
  }): Promise<TutorReply> {
    const messages = buildTutorMessages(params);
    const raw = await this.runJsonCompletion(messages, TUTOR_REPLY_SCHEMA, 220);
    const parsed = normalizeTutorReply(raw);
    return params.targetLanguage === "zh" ? enrichMandarinReply(parsed) : parsed;
  }

  async dissectSentence(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<DissectResult> {
    const messages = buildDissectMessages(params);
    const raw = await this.runJsonCompletion(messages, DISSECT_SCHEMA, 360);
    return normalizeDissectResult(raw, params.text);
  }

  async compareNuance(params: {
    words: string[];
    nativeLang: string;
  }): Promise<NuanceResult> {
    const messages = buildNuanceMessages(params);
    const raw = await this.runJsonCompletion(messages, NUANCE_SCHEMA, 360);
    return normalizeNuanceResult(raw, params.words);
  }

  async coachComposition(params: {
    text: string;
    nativeLang: string;
    hskLevel: number;
  }): Promise<ComposeResult> {
    const messages = buildComposeMessages(params);
    const raw = await this.runJsonCompletion(messages, COMPOSE_SCHEMA, 360);
    return normalizeComposeResult(raw, params.text);
  }

  async generateStory(params: {
    topic: string;
    nativeLang: string;
    hskLevel: number;
    lengthSentences: number;
  }): Promise<GeneratedStory> {
    const messages = buildStoryMessages(params);
    const raw = await this.runJsonCompletion(messages, STORY_SCHEMA, 420);
    return normalizeStoryResult(raw, params.topic, params.hskLevel, params.nativeLang);
  }
}
