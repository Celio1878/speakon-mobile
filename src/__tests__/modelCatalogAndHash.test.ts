import { describe, expect, it } from "bun:test";
import {
  MODEL_ARTIFACTS,
  MODEL_TIERS,
  SILERO_VAD_ARTIFACT_ID,
  findArtifactByFilenameOrSha,
  getArtifactsForTier,
  getTierInstallSummary,
  pickFallbackTier,
  recommendTierForMemory,
} from "@/models/catalog";
import { computeFileSha256Streaming, hashByteChunks } from "@/models/streamingSha256";
import type { InstalledModelState } from "@/types/domain";

function makeInstalled(id: string): InstalledModelState {
  const spec = MODEL_ARTIFACTS[id];
  return {
    id: spec.id,
    kind: spec.kind,
    tier: spec.tier,
    filename: spec.filename,
    fileUri: `file:///mock/${spec.filename}`,
    sha256: spec.sha256,
    sizeBytes: spec.sizeBytes,
    installedAt: "2026-12-05T00:00:00Z",
  };
}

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

  it("identifies active, installed, partial, and missing tier statuses and picks clean fallbacks", () => {
    const installed = [
      makeInstalled(MODEL_TIERS.lite.llmId),
      makeInstalled(MODEL_TIERS.lite.sttId),
      makeInstalled(MODEL_TIERS.balanced.llmId),
      makeInstalled(MODEL_TIERS.balanced.sttId),
      makeInstalled(MODEL_TIERS.pro.sttId),
      makeInstalled(SILERO_VAD_ARTIFACT_ID),
    ];
    const settings = {
      active_tier: "balanced" as const,
      active_llm_id: MODEL_TIERS.balanced.llmId,
      active_stt_id: MODEL_TIERS.balanced.sttId,
    };

    const lite = getTierInstallSummary("lite", installed, settings);
    const balanced = getTierInstallSummary("balanced", installed, settings);
    const pro = getTierInstallSummary("pro", installed, settings);

    expect(lite.status).toBe("installed");
    expect(lite.isActive).toBe(false);
    expect(balanced.status).toBe("active");
    expect(balanced.isActive).toBe(true);
    expect(pro.status).toBe("partial");
    expect(pro.installedCount).toBe(2);
    expect(pro.missingBytes).toBe(MODEL_ARTIFACTS[MODEL_TIERS.pro.llmId].sizeBytes);

    const onlyVad = getTierInstallSummary("pro", [makeInstalled(SILERO_VAD_ARTIFACT_ID)], settings);
    expect(onlyVad.status).toBe("partial");
    expect(onlyVad.installedCount).toBe(1);

    const none = getTierInstallSummary("pro", [], settings);
    expect(none.status).toBe("missing");

    // Removing balanced leaves lite complete -> fallback picks lite
    const afterRemovingBalanced = installed.filter(
      (m) => m.id !== MODEL_TIERS.balanced.llmId && m.id !== MODEL_TIERS.balanced.sttId,
    );
    expect(pickFallbackTier(afterRemovingBalanced)).toEqual({
      tier: "lite",
      llmId: MODEL_TIERS.lite.llmId,
      sttId: MODEL_TIERS.lite.sttId,
    });
    expect(pickFallbackTier([])).toBeNull();
  });

  it("uses native File.digest fast path and yielding async readBytes fallback cleanly", async () => {
    const mockNativeFile = {
      size: 1024,
      digest: async () => "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD",
    };
    const progressCalls: Array<[number, number]> = [];
    const nativeHash = await computeFileSha256Streaming(
      mockNativeFile as never,
      512,
      (done, total) => progressCalls.push([done, total]),
    );
    expect(nativeHash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(progressCalls).toEqual([[1024, 1024]]);

    const enc = new TextEncoder();
    const pieces = [enc.encode("ab"), enc.encode("c")];
    let idx = 0;
    let closed = false;
    const mockFallbackFile = {
      size: 3,
      open: () => ({
        size: 3,
        readBytes: async () => pieces[idx++] ?? new Uint8Array(0),
        close: () => {
          closed = true;
        },
      }),
    };
    const fallbackHash = await computeFileSha256Streaming(mockFallbackFile as never, 2);
    expect(fallbackHash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(closed).toBe(true);
  });
});
