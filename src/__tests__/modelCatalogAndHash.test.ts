import { describe, expect, it } from "bun:test";
import {
  MODEL_ARTIFACTS,
  MODEL_TIERS,
  findArtifactByFilenameOrSha,
  getArtifactsForTier,
  recommendTierForMemory,
} from "@/models/catalog";
import { hashByteChunks } from "@/models/streamingSha256";

describe("On-Device Model Catalog & Streaming SHA-256", () => {
  it("pins valid commit URLs, 64-char SHA-256 digests, and permissive Apache-2.0/MIT licenses", () => {
    const allowedLicenses = new Set(["Apache-2.0", "MIT"]);
    const entries = Object.values(MODEL_ARTIFACTS);
    expect(entries.length).toBe(7);
    for (const art of entries) {
      expect(art.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(art.url).toContain(`/resolve/${art.revision}/${art.filename}`);
      expect(art.sizeBytes).toBeGreaterThan(500_000);
      expect(allowedLicenses.has(art.license)).toBe(true);
    }
    expect(getArtifactsForTier("lite").length).toBe(3);
    expect(MODEL_TIERS.balanced.totalBytes).toBeLessThan(1_300_000_000);
  });

  it("recommends safe tiers and memory modes across RAM budgets", () => {
    expect(recommendTierForMemory(3 * 1024 ** 3)).toEqual({
      tier: "lite",
      memoryMode: "sequential",
      recommendedThreads: 4,
    });
    expect(recommendTierForMemory(6 * 1024 ** 3)).toEqual({
      tier: "balanced",
      memoryMode: "resident",
      recommendedThreads: 4,
    });
    expect(recommendTierForMemory(8 * 1024 ** 3)).toEqual({
      tier: "balanced",
      memoryMode: "resident",
      recommendedThreads: 6,
    });

    const match = findArtifactByFilenameOrSha("qwen2.5-0.5b-instruct-q4_k_m.gguf");
    expect(match?.id).toBe("llm-qwen2.5-0.5b-q4km");
  });

  it("computes exact streaming SHA-256 across chunked byte streams", async () => {
    const enc = new TextEncoder();
    const digest = await hashByteChunks([enc.encode("abc"), enc.encode("")]);
    expect(digest).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    const multiChunk = await hashByteChunks([enc.encode("speak"), enc.encode("on-local")]);
    const singleChunk = await hashByteChunks([enc.encode("speakon-local")]);
    expect(multiChunk).toBe(singleChunk);
  });
});
