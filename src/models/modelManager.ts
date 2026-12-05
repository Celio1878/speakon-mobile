import { Directory, DownloadTask, File, Paths } from "expo-file-system";
import {
  MODEL_ARTIFACTS,
  MODEL_TIERS,
  SILERO_VAD_ARTIFACT_ID,
  findArtifactByFilenameOrSha,
  getArtifactsForTier,
  pickFallbackTier,
} from "@/models/catalog";
import { pickSingleFileSafely } from "@/models/filePicker";
import { computeFileSha256Streaming } from "@/models/streamingSha256";
import type { LocalSpeakOnDb } from "@/storage/localDatabase";
import type {
  DownloadProgressState,
  InstalledModelState,
  ModelArtifactKind,
  ModelArtifactSpec,
  ModelTierId,
} from "@/types/domain";

const MODELS_DIR_NAME = "speakon-models";

export const INITIAL_DOWNLOAD_STATE: DownloadProgressState = {
  activeTier: null,
  currentArtifactId: null,
  currentFilename: null,
  phase: "idle",
  artifactBytesWritten: 0,
  artifactBytesTotal: 0,
  overallBytesWritten: 0,
  overallBytesTotal: 0,
  errorMessage: null,
};

export function getModelsDirectory(): Directory {
  const dir = new Directory(Paths.document, MODELS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export function getAvailableStorageBytes(): number {
  return Paths.availableDiskSpace ?? 0;
}

/**
 * Downloads, verifies (4 MiB streaming SHA-256), imports, and tracks on-device AI artifacts.
 */
export class ModelManager {
  private readonly db: LocalSpeakOnDb;
  private activeTask: DownloadTask | null = null;
  private cancelled = false;
  private onUnloadCallbacks: Partial<Record<ModelArtifactKind, () => Promise<void> | void>> = {};

  constructor(db: LocalSpeakOnDb) {
    this.db = db;
  }

  registerUnloadHooks(hooks: Partial<Record<ModelArtifactKind, () => Promise<void> | void>>): void {
    this.onUnloadCallbacks = hooks;
  }

  listInstalled(): InstalledModelState[] {
    const rows = this.db.listInstalledModels();
    const valid: InstalledModelState[] = [];
    for (const row of rows) {
      try {
        const f = new File(row.fileUri);
        if (f.exists) {
          valid.push(row);
        } else {
          this.db.removeInstalledModel(row.id);
        }
      } catch {
        this.db.removeInstalledModel(row.id);
      }
    }
    return valid;
  }

  getActiveModelPath(kind: ModelArtifactKind): InstalledModelState | null {
    const installed = this.listInstalled().filter((m) => m.kind === kind);
    if (installed.length === 0) return null;
    const settings = this.db.getSettings();
    const preferredId =
      kind === "llm" ? settings.active_llm_id : kind === "stt" ? settings.active_stt_id : null;
    if (preferredId) {
      const exact = installed.find((m) => m.id === preferredId);
      if (exact) return exact;
    }
    const tierMatch = installed.find((m) => m.tier === settings.active_tier);
    return tierMatch ?? installed[0];
  }

  /**
   * Scans `Paths.document/speakon-models/` for files pre-pushed via adb during emulator testing
   * and registers matching catalog artifacts after streaming SHA-256 verification.
   */
  async scanPreloadedModels(): Promise<InstalledModelState[]> {
    const dir = getModelsDirectory();
    const entries = dir.list();
    const registered: InstalledModelState[] = [];
    const already = new Set(this.listInstalled().map((m) => m.id));

    for (const entry of entries) {
      if (!(entry instanceof File)) continue;
      if (entry.name.endsWith(".part")) continue;
      const spec = findArtifactByFilenameOrSha(entry.name);
      if (!spec || already.has(spec.id)) continue;

      const digest = await computeFileSha256Streaming(entry);
      if (digest.toLowerCase() !== spec.sha256.toLowerCase()) continue;

      const record: InstalledModelState = {
        id: spec.id,
        kind: spec.kind,
        tier: spec.tier,
        filename: spec.filename,
        fileUri: entry.uri,
        sha256: digest,
        sizeBytes: entry.size ?? spec.sizeBytes,
        installedAt: new Date().toISOString(),
      };
      this.db.upsertInstalledModel(record);
      registered.push(record);
    }
    return registered;
  }

  async downloadTier(
    tier: ModelTierId,
    onProgress: (state: DownloadProgressState) => void,
  ): Promise<InstalledModelState[]> {
    const specs = getArtifactsForTier(tier);
    const existingMap = new Map(this.listInstalled().map((m) => [m.id, m]));
    const missing = specs.filter((s) => !existingMap.has(s.id));

    if (missing.length === 0) {
      this.activateTierSettings(tier, specs);
      onProgress(INITIAL_DOWNLOAD_STATE);
      return specs.map((s) => existingMap.get(s.id)!);
    }

    const neededBytes = missing.reduce((sum, s) => sum + s.sizeBytes, 0);
    const freeBytes = getAvailableStorageBytes();
    if (freeBytes > 0 && freeBytes < Math.round(neededBytes * 1.15)) {
      throw new Error(
        `Insufficient free storage: need ~${Math.ceil((neededBytes * 1.15) / (1024 * 1024))} MB, have ${Math.floor(freeBytes / (1024 * 1024))} MB`,
      );
    }

    this.cancelled = false;
    const totalBytes = missing.reduce((sum, s) => sum + s.sizeBytes, 0);
    let completedBytes = 0;
    const dir = getModelsDirectory();

    for (const spec of missing) {
      if (this.cancelled) {
        onProgress(INITIAL_DOWNLOAD_STATE);
        return this.listInstalled();
      }

      const partFile = new File(dir, `${spec.filename}.part`);
      if (partFile.exists) {
        partFile.delete();
      }
      const destFile = new File(dir, spec.filename);
      if (destFile.exists) {
        // Re-verify existing intact file before re-downloading.
        const existingHash = await computeFileSha256Streaming(destFile);
        if (existingHash.toLowerCase() === spec.sha256.toLowerCase()) {
          this.persistSpec(spec, destFile, existingHash);
          completedBytes += spec.sizeBytes;
          continue;
        }
        destFile.delete();
      }

      const task = new DownloadTask(spec.url, partFile, {
        onProgress: (ev) => {
          onProgress({
            activeTier: tier,
            currentArtifactId: spec.id,
            currentFilename: spec.filename,
            phase: "downloading",
            artifactBytesWritten: ev.bytesWritten,
            artifactBytesTotal: ev.totalBytes > 0 ? ev.totalBytes : spec.sizeBytes,
            overallBytesWritten: completedBytes + ev.bytesWritten,
            overallBytesTotal: totalBytes,
            errorMessage: null,
          });
        },
      });
      this.activeTask = task;

      let downloaded: File | null = null;
      try {
        downloaded = await task.downloadAsync();
      } finally {
        if (this.activeTask === task) {
          this.activeTask = null;
        }
        try {
          task.release();
        } catch {
          // Safe cleanup on mock/older runtimes.
        }
      }

      if (!downloaded || this.cancelled) {
        if (partFile.exists) partFile.delete();
        onProgress(INITIAL_DOWNLOAD_STATE);
        return this.listInstalled();
      }

      onProgress({
        activeTier: tier,
        currentArtifactId: spec.id,
        currentFilename: spec.filename,
        phase: "verifying",
        artifactBytesWritten: spec.sizeBytes,
        artifactBytesTotal: spec.sizeBytes,
        overallBytesWritten: completedBytes + spec.sizeBytes,
        overallBytesTotal: totalBytes,
        errorMessage: null,
      });
      // Yield one tick so "Verifying SHA-256..." paints cleanly before hashing starts.
      await new Promise((resolve) => setTimeout(resolve, 0));

      const actualHash = await computeFileSha256Streaming(downloaded);
      if (actualHash.toLowerCase() !== spec.sha256.toLowerCase()) {
        if (downloaded.exists) downloaded.delete();
        throw new Error(
          `SHA-256 verification failed for ${spec.filename}: expected ${spec.sha256}, got ${actualHash}`,
        );
      }

      if (destFile.exists) destFile.delete();
      await downloaded.move(destFile, { overwrite: true });
      this.persistSpec(spec, destFile, actualHash);
      completedBytes += spec.sizeBytes;
    }

    this.activateTierSettings(tier, specs);
    onProgress(INITIAL_DOWNLOAD_STATE);
    return this.listInstalled();
  }

  async pauseDownload(onProgress?: (state: DownloadProgressState) => void): Promise<void> {
    if (!this.activeTask) return;
    await this.activeTask.pauseAsync();
    onProgress?.({
      ...INITIAL_DOWNLOAD_STATE,
      phase: "paused",
    });
  }

  async resumeDownload(): Promise<void> {
    if (!this.activeTask) return;
    await this.activeTask.resumeAsync();
  }

  cancelDownload(): void {
    this.cancelled = true;
    this.activeTask?.cancel();
    this.activeTask = null;
  }

  /**
   * Import a local `.gguf` or `.bin` model file selected via system picker (for offline devices / emulators).
   */
  async importLocalModel(): Promise<InstalledModelState | null> {
    const sourceFile = await pickSingleFileSafely();
    if (!sourceFile) {
      return null;
    }
    const actualHash = await computeFileSha256Streaming(sourceFile);
    const matched = findArtifactByFilenameOrSha(sourceFile.name, actualHash);
    if (!matched) {
      throw new Error(
        `Unrecognized model file "${sourceFile.name}". Select a pinned SpeakOn Qwen2.5/Qwen3 GGUF, Whisper bin, or Silero VAD bin.`,
      );
    }
    if (actualHash.toLowerCase() !== matched.sha256.toLowerCase()) {
      throw new Error(`Model checksum mismatch for ${sourceFile.name}`);
    }

    const dir = getModelsDirectory();
    const dest = new File(dir, matched.filename);
    if (dest.exists) dest.delete();
    await sourceFile.copy(dest, { overwrite: true });

    const record = this.persistSpec(matched, dest, actualHash);
    if (matched.kind === "llm") {
      this.db.updateSettings({ active_llm_id: matched.id, active_tier: matched.tier });
    } else if (matched.kind === "stt") {
      this.db.updateSettings({ active_stt_id: matched.id });
    }
    return record;
  }

  async unloadLoadedModels(): Promise<void> {
    await Promise.all([
      this.onUnloadCallbacks.llm?.(),
      this.onUnloadCallbacks.stt?.(),
      this.onUnloadCallbacks.vad?.(),
    ]);
  }

  async activateTier(tier: ModelTierId): Promise<void> {
    const specs = getArtifactsForTier(tier);
    const installedIds = new Set(this.listInstalled().map((m) => m.id));
    const hasAll = specs.every((s) => installedIds.has(s.id));
    if (!hasAll) {
      throw new Error(`Cannot activate tier "${tier}" until all files are installed.`);
    }
    const current = this.db.getSettings();
    const def = MODEL_TIERS[tier];
    if (
      current.active_tier !== tier ||
      current.active_llm_id !== def.llmId ||
      current.active_stt_id !== def.sttId
    ) {
      await this.unloadLoadedModels();
      this.activateTierSettings(tier, specs);
    }
  }

  async deleteModel(id: string): Promise<void> {
    const installed = this.listInstalled().find((m) => m.id === id);
    if (!installed) return;
    await this.onUnloadCallbacks[installed.kind]?.();
    this.removeArtifactFileAndRow(installed.id, installed.fileUri, installed.filename);
    this.reconcileActiveSettingsAfterDelete(id);
  }

  async deleteTier(tier: ModelTierId, includeSharedVadWhenUnused = true): Promise<void> {
    const current = this.db.getSettings();
    if (current.active_tier === tier) {
      await this.unloadLoadedModels();
    }

    const tierArtifacts = getArtifactsForTier(tier);
    const nonVadTargets = tierArtifacts.filter((a) => a.kind !== "vad");
    const installedById = new Map(this.listInstalled().map((m) => [m.id, m]));

    for (const spec of nonVadTargets) {
      const existing = installedById.get(spec.id);
      this.removeArtifactFileAndRow(spec.id, existing?.fileUri, spec.filename);
    }

    if (includeSharedVadWhenUnused) {
      const remainingNonVad = this.listInstalled().filter((m) => m.kind !== "vad");
      if (remainingNonVad.length === 0) {
        const vadSpec = MODEL_ARTIFACTS[SILERO_VAD_ARTIFACT_ID];
        const existingVad = installedById.get(SILERO_VAD_ARTIFACT_ID);
        this.removeArtifactFileAndRow(
          SILERO_VAD_ARTIFACT_ID,
          existingVad?.fileUri,
          vadSpec.filename,
        );
      }
    }

    const fallback = pickFallbackTier(this.listInstalled());
    this.db.updateSettings({
      active_tier: fallback?.tier ?? current.active_tier,
      active_llm_id: fallback?.llmId ?? null,
      active_stt_id: fallback?.sttId ?? null,
    });
  }

  async reinstallTier(
    tier: ModelTierId,
    onProgress: (state: DownloadProgressState) => void,
  ): Promise<InstalledModelState[]> {
    await this.unloadLoadedModels();
    await this.deleteTier(tier, false);
    const vadSpec = MODEL_ARTIFACTS[SILERO_VAD_ARTIFACT_ID];
    const installedVad = this.listInstalled().find((m) => m.id === SILERO_VAD_ARTIFACT_ID);
    this.removeArtifactFileAndRow(
      SILERO_VAD_ARTIFACT_ID,
      installedVad?.fileUri,
      vadSpec.filename,
    );
    return this.downloadTier(tier, onProgress);
  }

  async deleteAllModels(): Promise<void> {
    await this.unloadLoadedModels();
    for (const model of this.listInstalled()) {
      this.removeArtifactFileAndRow(model.id, model.fileUri, model.filename);
    }
    this.db.updateSettings({ active_llm_id: null, active_stt_id: null });
  }

  private removeArtifactFileAndRow(id: string, fileUri?: string, filename?: string): void {
    const dir = getModelsDirectory();
    if (fileUri) {
      try {
        const f = new File(fileUri);
        if (f.exists) f.delete();
      } catch {
        // Ignore missing/already removed file URI.
      }
    }
    if (filename) {
      for (const candidate of [filename, `${filename}.part`]) {
        try {
          const f = new File(dir, candidate);
          if (f.exists) f.delete();
        } catch {
          // Ignore missing file.
        }
      }
    }
    this.db.removeInstalledModel(id);
  }

  private reconcileActiveSettingsAfterDelete(removedId: string): void {
    const remaining = this.listInstalled();
    const settings = this.db.getSettings();
    if (settings.active_llm_id === removedId || settings.active_stt_id === removedId) {
      const fallback = pickFallbackTier(remaining);
      this.db.updateSettings({
        active_tier: fallback?.tier ?? settings.active_tier,
        active_llm_id: fallback?.llmId ?? null,
        active_stt_id: fallback?.sttId ?? null,
      });
    }
  }

  private persistSpec(
    spec: ModelArtifactSpec,
    file: File,
    sha256Hex: string,
  ): InstalledModelState {
    const record: InstalledModelState = {
      id: spec.id,
      kind: spec.kind,
      tier: spec.tier,
      filename: spec.filename,
      fileUri: file.uri,
      sha256: sha256Hex,
      sizeBytes: file.size ?? spec.sizeBytes,
      installedAt: new Date().toISOString(),
    };
    this.db.upsertInstalledModel(record);
    return record;
  }

  private activateTierSettings(tier: ModelTierId, specs: ModelArtifactSpec[]): void {
    const llm = specs.find((s) => s.kind === "llm")?.id ?? MODEL_ARTIFACTS[specs[0].id]?.id ?? null;
    const stt = specs.find((s) => s.kind === "stt")?.id ?? null;
    this.db.updateSettings({
      active_tier: tier,
      active_llm_id: llm,
      active_stt_id: stt,
    });
  }
}
