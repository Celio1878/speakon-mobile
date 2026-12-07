export type VadPatiencePreset = "quick" | "natural" | "patient";

export interface VadPatienceSpec {
  baseSilenceMs: number;
  shortFragmentSilenceMs: number;
  postTtsSpeakerCooldownMs: number;
  postTtsEarpieceCooldownMs: number;
}

export const SILERO_ENTRY_THRESHOLD = 0.5;
export const SILERO_CONTINUE_THRESHOLD = 0.38;

export const VAD_PATIENCE_CONFIG: Record<VadPatiencePreset, VadPatienceSpec> = {
  quick: {
    baseSilenceMs: 1000,
    shortFragmentSilenceMs: 1350,
    postTtsSpeakerCooldownMs: 500,
    postTtsEarpieceCooldownMs: 280,
  },
  natural: {
    baseSilenceMs: 1500,
    shortFragmentSilenceMs: 2100,
    postTtsSpeakerCooldownMs: 650,
    postTtsEarpieceCooldownMs: 350,
  },
  patient: {
    baseSilenceMs: 2300,
    shortFragmentSilenceMs: 2800,
    postTtsSpeakerCooldownMs: 800,
    postTtsEarpieceCooldownMs: 450,
  },
};

/**
 * Computes the adaptive silence commit threshold based on the learner's patience preset
 * and how long the current utterance has lasted so short mid-thought pauses aren't cut off.
 */
export function computeEffectiveSilenceMs(
  preset: VadPatiencePreset,
  spokenDurationMs: number,
): number {
  const cfg = VAD_PATIENCE_CONFIG[preset] ?? VAD_PATIENCE_CONFIG.natural;
  const duration = Math.max(0, spokenDurationMs);

  if (duration < 1800) {
    return cfg.shortFragmentSilenceMs;
  }
  if (duration < 4500) {
    const t = (duration - 1800) / (4500 - 1800);
    return Math.round(
      cfg.shortFragmentSilenceMs + (cfg.baseSilenceMs - cfg.shortFragmentSilenceMs) * t,
    );
  }
  return cfg.baseSilenceMs;
}

/**
 * Computes normalized silence countdown progress in [0, 1].
 */
export function computeSilenceProgress(silenceElapsedMs: number, targetSilenceMs: number): number {
  if (targetSilenceMs <= 0) return silenceElapsedMs > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, silenceElapsedMs / targetSilenceMs));
}

/**
 * Returns the recommended post-TTS mic cooldown for the active patience preset and audio route.
 */
export function getPostTtsCooldownMs(
  preset: VadPatiencePreset,
  useEarpiece: boolean,
): number {
  const cfg = VAD_PATIENCE_CONFIG[preset] ?? VAD_PATIENCE_CONFIG.natural;
  return useEarpiece ? cfg.postTtsEarpieceCooldownMs : cfg.postTtsSpeakerCooldownMs;
}
