import type {
  InstalledModelState,
  ModelArtifactSpec,
  ModelTierId,
  RuntimeMemoryMode,
  UserSettings,
} from "@/types/domain";

export const TIER_ORDER: readonly ModelTierId[] = ["lite", "balanced", "pro"];

export type TierInstallStatus = "active" | "installed" | "partial" | "missing";

export interface TierInstallSummary {
  tier: ModelTierId;
  status: TierInstallStatus;
  installedCount: number;
  totalCount: number;
  installedBytes: number;
  missingBytes: number;
  isActive: boolean;
}

export interface ModelTierDefinition {
  id: ModelTierId;
  titleKey: string;
  descKey: string;
  minRamGb: number;
  llmId: string;
  sttId: string;
  vadId: string;
  totalBytes: number;
}

export const SILERO_VAD_ARTIFACT_ID = "vad-silero-v6.2.0";

export const MODEL_ARTIFACTS: Record<string, ModelArtifactSpec> = {
  "llm-qwen2.5-0.5b-q4km": {
    id: "llm-qwen2.5-0.5b-q4km",
    kind: "llm",
    tier: "lite",
    label: "Qwen2.5 0.5B Instruct (Q4_K_M)",
    filename: "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    repoId: "Qwen/Qwen2.5-0.5B-Instruct-GGUF",
    revision: "9217f5db79a29953eb74d5343926648285ec7e67",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf",
    sha256: "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db",
    sizeBytes: 491400032,
    license: "Apache-2.0",
  },
  "stt-whisper-tiny-q5_1": {
    id: "stt-whisper-tiny-q5_1",
    kind: "stt",
    tier: "lite",
    label: "Whisper Tiny Multilingual (Q5_1)",
    filename: "ggml-tiny-q5_1.bin",
    repoId: "ggerganov/whisper.cpp",
    revision: "5359861c739e955e79d9a303bcbc70fb988958b1",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny-q5_1.bin",
    sha256: "818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7",
    sizeBytes: 32152673,
    license: "MIT",
  },
  "llm-qwen2.5-1.5b-q4km": {
    id: "llm-qwen2.5-1.5b-q4km",
    kind: "llm",
    tier: "balanced",
    label: "Qwen2.5 1.5B Instruct (Q4_K_M)",
    filename: "qwen2.5-1.5b-instruct-q4_k_m.gguf",
    repoId: "Qwen/Qwen2.5-1.5B-Instruct-GGUF",
    revision: "91cad51170dc346986eccefdc2dd33a9da36ead9",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf",
    sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
    sizeBytes: 1117320736,
    license: "Apache-2.0",
  },
  "stt-whisper-base-q5_1": {
    id: "stt-whisper-base-q5_1",
    kind: "stt",
    tier: "balanced",
    label: "Whisper Base Multilingual (Q5_1)",
    filename: "ggml-base-q5_1.bin",
    repoId: "ggerganov/whisper.cpp",
    revision: "5359861c739e955e79d9a303bcbc70fb988958b1",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin",
    sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
    sizeBytes: 59707625,
    license: "MIT",
  },
  "llm-qwen3-1.7b-q8_0": {
    id: "llm-qwen3-1.7b-q8_0",
    kind: "llm",
    tier: "pro",
    label: "Qwen3 1.7B (Q8_0 High Precision)",
    filename: "Qwen3-1.7B-Q8_0.gguf",
    repoId: "Qwen/Qwen3-1.7B-GGUF",
    revision: "90862c4b9d2787eaed51d12237eafdfe7c5f6077",
    url: "https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/90862c4b9d2787eaed51d12237eafdfe7c5f6077/Qwen3-1.7B-Q8_0.gguf",
    sha256: "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a",
    sizeBytes: 1834426016,
    license: "Apache-2.0",
  },
  "stt-whisper-small-q5_1": {
    id: "stt-whisper-small-q5_1",
    kind: "stt",
    tier: "pro",
    label: "Whisper Small Multilingual (Q5_1)",
    filename: "ggml-small-q5_1.bin",
    repoId: "ggerganov/whisper.cpp",
    revision: "5359861c739e955e79d9a303bcbc70fb988958b1",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin",
    sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
    sizeBytes: 190085487,
    license: "MIT",
  },
  [SILERO_VAD_ARTIFACT_ID]: {
    id: SILERO_VAD_ARTIFACT_ID,
    kind: "vad",
    tier: "lite",
    label: "Silero VAD v6.2.0",
    filename: "ggml-silero-v6.2.0.bin",
    repoId: "ggml-org/whisper-vad",
    revision: "9ffd54a1e1ee413ddf265af9913beaf518d1639b",
    url: "https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin",
    sha256: "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987",
    sizeBytes: 885098,
    license: "MIT",
  },
};

function sumTierBytes(llmId: string, sttId: string): number {
  return (
    MODEL_ARTIFACTS[llmId].sizeBytes +
    MODEL_ARTIFACTS[sttId].sizeBytes +
    MODEL_ARTIFACTS[SILERO_VAD_ARTIFACT_ID].sizeBytes
  );
}

export const MODEL_TIERS: Record<ModelTierId, ModelTierDefinition> = {
  lite: {
    id: "lite",
    titleKey: "models.tierLiteTitle",
    descKey: "models.tierLiteDesc",
    minRamGb: 3,
    llmId: "llm-qwen2.5-0.5b-q4km",
    sttId: "stt-whisper-tiny-q5_1",
    vadId: SILERO_VAD_ARTIFACT_ID,
    totalBytes: sumTierBytes("llm-qwen2.5-0.5b-q4km", "stt-whisper-tiny-q5_1"),
  },
  balanced: {
    id: "balanced",
    titleKey: "models.tierBalancedTitle",
    descKey: "models.tierBalancedDesc",
    minRamGb: 5,
    llmId: "llm-qwen2.5-1.5b-q4km",
    sttId: "stt-whisper-base-q5_1",
    vadId: SILERO_VAD_ARTIFACT_ID,
    totalBytes: sumTierBytes("llm-qwen2.5-1.5b-q4km", "stt-whisper-base-q5_1"),
  },
  pro: {
    id: "pro",
    titleKey: "models.tierProTitle",
    descKey: "models.tierProDesc",
    minRamGb: 8,
    llmId: "llm-qwen3-1.7b-q8_0",
    sttId: "stt-whisper-small-q5_1",
    vadId: SILERO_VAD_ARTIFACT_ID,
    totalBytes: sumTierBytes("llm-qwen3-1.7b-q8_0", "stt-whisper-small-q5_1"),
  },
};

export function getArtifactsForTier(tier: ModelTierId): ModelArtifactSpec[] {
  const def = MODEL_TIERS[tier];
  return [MODEL_ARTIFACTS[def.llmId], MODEL_ARTIFACTS[def.sttId], MODEL_ARTIFACTS[def.vadId]];
}

export function findArtifactByFilenameOrSha(
  filename: string,
  sha256?: string,
): ModelArtifactSpec | null {
  const normalizedSha = sha256?.trim().toLowerCase();
  const baseName = filename.trim().split("/").pop()?.toLowerCase() ?? "";
  for (const spec of Object.values(MODEL_ARTIFACTS)) {
    if (normalizedSha && spec.sha256.toLowerCase() === normalizedSha) {
      return spec;
    }
    if (baseName && spec.filename.toLowerCase() === baseName) {
      return spec;
    }
  }
  return null;
}

export function recommendTierForMemory(totalMemoryBytes: number | null): {
  tier: ModelTierId;
  memoryMode: RuntimeMemoryMode;
  recommendedThreads: number;
} {
  if (!totalMemoryBytes || totalMemoryBytes <= 0) {
    return { tier: "lite", memoryMode: "sequential", recommendedThreads: 4 };
  }
  const gb = totalMemoryBytes / (1024 * 1024 * 1024);
  if (gb < 4.5) {
    return { tier: "lite", memoryMode: "sequential", recommendedThreads: 4 };
  }
  if (gb < 7.5) {
    return { tier: "balanced", memoryMode: "resident", recommendedThreads: 4 };
  }
  return { tier: "balanced", memoryMode: "resident", recommendedThreads: 6 };
}

export function formatBytesCompact(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

/**
 * Computes install status (`active`, `installed`, `partial`, `missing`) and byte totals for a tier.
 */
export function getTierInstallSummary(
  tier: ModelTierId,
  installedModels: readonly InstalledModelState[],
  settings: Pick<UserSettings, "active_tier" | "active_llm_id" | "active_stt_id">,
): TierInstallSummary {
  const artifacts = getArtifactsForTier(tier);
  const byId = new Map(installedModels.map((m) => [m.id, m]));

  let installedCount = 0;
  let installedBytes = 0;
  let missingBytes = 0;
  for (const art of artifacts) {
    const rec = byId.get(art.id);
    if (rec) {
      installedCount += 1;
      installedBytes += rec.sizeBytes || art.sizeBytes;
    } else {
      missingBytes += art.sizeBytes;
    }
  }

  const allInstalled = installedCount === artifacts.length;
  const def = MODEL_TIERS[tier];
  const isActive =
    allInstalled &&
    settings.active_tier === tier &&
    (!settings.active_llm_id || settings.active_llm_id === def.llmId);

  let status: TierInstallStatus = "missing";
  if (isActive) {
    status = "active";
  } else if (allInstalled) {
    status = "installed";
  } else if (installedCount > 0) {
    status = "partial";
  }

  return {
    tier,
    status,
    installedCount,
    totalCount: artifacts.length,
    installedBytes,
    missingBytes,
    isActive,
  };
}

/**
 * Picks the best remaining installed tier when the currently active model or tier is removed.
 */
export function pickFallbackTier(
  remainingModels: readonly InstalledModelState[],
): { tier: ModelTierId; llmId: string | null; sttId: string | null } | null {
  const byId = new Map(remainingModels.map((m) => [m.id, m]));
  for (const tier of TIER_ORDER) {
    const def = MODEL_TIERS[tier];
    if (byId.has(def.llmId) && byId.has(def.sttId)) {
      return { tier, llmId: def.llmId, sttId: def.sttId };
    }
  }
  const anyLlm = remainingModels.find((m) => m.kind === "llm") ?? null;
  const anyStt = remainingModels.find((m) => m.kind === "stt") ?? null;
  if (!anyLlm && !anyStt) return null;
  return {
    tier: anyLlm?.tier ?? anyStt?.tier ?? "lite",
    llmId: anyLlm?.id ?? null,
    sttId: anyStt?.id ?? null,
  };
}
