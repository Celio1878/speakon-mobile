import { describe, expect, it } from "bun:test";
import {
  SILERO_CONTINUE_THRESHOLD,
  SILERO_ENTRY_THRESHOLD,
  VAD_PATIENCE_CONFIG,
  computeEffectiveSilenceMs,
  computeSilenceProgress,
  getPostTtsCooldownMs,
} from "@/engine/vadPure";

describe("Adaptive Hands-Free VAD Pure Helpers", () => {
  it("defines distinct patience presets with longer pauses for short fragments", () => {
    expect(VAD_PATIENCE_CONFIG.quick.baseSilenceMs).toBeLessThan(
      VAD_PATIENCE_CONFIG.natural.baseSilenceMs,
    );
    expect(VAD_PATIENCE_CONFIG.natural.baseSilenceMs).toBeLessThan(
      VAD_PATIENCE_CONFIG.patient.baseSilenceMs,
    );

    expect(computeEffectiveSilenceMs("natural", 900)).toBe(
      VAD_PATIENCE_CONFIG.natural.shortFragmentSilenceMs,
    );
    expect(computeEffectiveSilenceMs("natural", 6000)).toBe(
      VAD_PATIENCE_CONFIG.natural.baseSilenceMs,
    );

    const mid = computeEffectiveSilenceMs("natural", 3150);
    expect(mid).toBeGreaterThan(VAD_PATIENCE_CONFIG.natural.baseSilenceMs);
    expect(mid).toBeLessThan(VAD_PATIENCE_CONFIG.natural.shortFragmentSilenceMs);
  });

  it("clamps silence progress and applies hysteresis and route-aware cooldowns", () => {
    expect(computeSilenceProgress(-100, 1500)).toBe(0);
    expect(computeSilenceProgress(750, 1500)).toBeCloseTo(0.5, 5);
    expect(computeSilenceProgress(3000, 1500)).toBe(1);

    expect(SILERO_CONTINUE_THRESHOLD).toBeLessThan(SILERO_ENTRY_THRESHOLD);
    expect(getPostTtsCooldownMs("natural", true)).toBeLessThan(
      getPostTtsCooldownMs("natural", false),
    );
    expect(getPostTtsCooldownMs("patient", false)).toBeGreaterThan(
      getPostTtsCooldownMs("quick", false),
    );
  });
});
