import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { extractReadySentences, resolveSpeechVoiceOption, splitTtsChunks } from "@/engine/ttsPure";

const MOBILE_ROOT = path.resolve(import.meta.dir, "../..");

describe("OnDeviceTtsService Android & Guard Helpers", () => {
  it("omits explicit voice option on Android to avoid getVoices NPE while preserving iOS voices", () => {
    expect(resolveSpeechVoiceOption("android", "en-us-x-sfg-local")).toBeUndefined();
    expect(resolveSpeechVoiceOption("android", undefined)).toBeUndefined();
    expect(resolveSpeechVoiceOption("ios", "com.apple.voice.compact.en-US.Samantha")).toBe(
      "com.apple.voice.compact.en-US.Samantha",
    );
    expect(resolveSpeechVoiceOption("ios", "")).toBeUndefined();
  });

  it("splits oversized utterances under native Android TTS limits without losing text", () => {
    expect(splitTtsChunks("   ")).toEqual([]);
    expect(splitTtsChunks("Hello world!")).toEqual(["Hello world!"]);

    const sentence = "This is a practice sentence for offline speech synthesis. ";
    const bigText = sentence.repeat(85);
    const chunks = splitTtsChunks(bigText, 350);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(350);
    }
    expect(chunks.join(" ").replace(/\s+/g, " ").trim()).toBe(bigText.trim());
  });

  it("extracts completed spoken sentences while preserving abbreviations and flushing tails", () => {
    const first = extractReadySentences("Hello there! How is Dr. Smith doing today? I hope", false);
    expect(first.sentences).toEqual(["Hello there!", "How is Dr. Smith doing today?"]);
    expect(first.remainder).toBe("I hope");

    const zh = extractReadySentences("你好！请问今天想喝点什么？我推荐", false);
    expect(zh.sentences).toEqual(["你好！", "请问今天想喝点什么？"]);
    expect(zh.remainder).toBe("我推荐");

    const flushed = extractReadySentences("Final clause without period", true);
    expect(flushed.sentences).toEqual(["Final clause without period"]);
    expect(flushed.remainder).toBe("");
  });

  it("uses native Expo Router formSheet screens instead of legacy React Native Modal components", () => {
    for (const folder of ["app", "src"]) {
      const dir = path.join(MOBILE_ROOT, folder);
      if (!fs.existsSync(dir)) continue;
      for (const rel of fs.readdirSync(dir, { recursive: true }) as string[]) {
        if (!/\.(tsx|jsx)$/.test(rel)) continue;
        const src = fs.readFileSync(path.join(dir, rel), "utf8");
        expect(src).not.toMatch(/<Modal\b/);
      }
    }
  });
});
