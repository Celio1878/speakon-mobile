import { describe, expect, it } from "bun:test";
import { SPEAKON_LANGUAGES } from "@/lib/languages";
import { MODEL_ARTIFACTS } from "@/models/catalog";
import {
  KOKORO_VOICE_PACK_ID,
  VOICE_PACKS,
  VOICE_PACK_ORDER,
  findDefaultSpeakerForLanguage,
  getVoicePacksForLanguage,
} from "@/models/voiceCatalog";

describe("Offline Neural Voice Pack Catalog", () => {
  it("covers all 7 languages with valid SHA-256 checksums, URLs, and licenses without modifying LLM/STT catalog", () => {
    expect(Object.keys(MODEL_ARTIFACTS).length).toBe(7);

    const allowedLicenses = new Set(["Apache-2.0", "MIT"]);
    for (const id of VOICE_PACK_ORDER) {
      const pack = VOICE_PACKS[id];
      expect(pack).toBeDefined();
      expect(pack.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(pack.url).toContain("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/");
      expect(pack.sizeBytes).toBeGreaterThan(10_000_000);
      expect(allowedLicenses.has(pack.license)).toBe(true);
      expect(pack.speakers.length).toBeGreaterThan(0);
    }

    for (const lang of SPEAKON_LANGUAGES) {
      const packs = getVoicePacksForLanguage(lang.code);
      expect(packs.some((p) => p.engine === "piper")).toBe(true);
    }
  });

  it("prioritizes Kokoro studio pack for English and Mandarin with verified speaker IDs", () => {
    const enPacks = getVoicePacksForLanguage("en");
    const zhPacks = getVoicePacksForLanguage("zh");
    expect(enPacks[0]?.id).toBe(KOKORO_VOICE_PACK_ID);
    expect(zhPacks[0]?.id).toBe(KOKORO_VOICE_PACK_ID);

    const enDefault = findDefaultSpeakerForLanguage(KOKORO_VOICE_PACK_ID, "en");
    const zhDefault = findDefaultSpeakerForLanguage(KOKORO_VOICE_PACK_ID, "zh");
    expect(enDefault?.sid).toBe(3);
    expect(zhDefault?.sid).toBe(45);
  });
});
