import { Directory, DownloadTask, File, Paths } from "expo-file-system";
import { Platform, TurboModuleRegistry } from "react-native";
import { getAvailableStorageBytes } from "@/models/modelManager";
import { computeFileSha256Streaming } from "@/models/streamingSha256";
import { VOICE_PACKS } from "@/models/voiceCatalog";
import type { LocalSpeakOnDb } from "@/storage/localDatabase";
import type { InstalledVoicePackState, VoiceDownloadProgressState } from "@/types/domain";

const VOICES_DIR_NAME = "speakon-voices";

export const INITIAL_VOICE_DOWNLOAD_STATE: VoiceDownloadProgressState = {
  activePackId: null,
  phase: "idle",
  bytesWritten: 0,
  bytesTotal: 0,
  extractPercent: 0,
  errorMessage: null,
};

function toNativePath(fileUri: string): string {
  return fileUri.startsWith("file://") ? fileUri.slice(7) : fileUri;
}

export function getVoicesRootDirectory(): Directory {
  const dir = new Directory(Paths.document, VOICES_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function resolveExtractedModelDir(rootDir: Directory, preferredSubdirName: string): Directory {
  const nested = new Directory(rootDir, preferredSubdirName);
  if (nested.exists) {
    return nested;
  }
  try {
    for (const entry of rootDir.list()) {
      if (entry instanceof Directory) {
        return entry;
      }
    }
  } catch {
    // fallback to rootDir
  }
  return rootDir;
}

function directoryHasOnnxOrTokens(dir: Directory): boolean {
  if (!dir.exists) return false;
  try {
    const entries = dir.list();
    return entries.some(
      (e) =>
        e instanceof File &&
        (e.name.endsWith(".onnx") || e.name === "tokens.txt" || e.name.endsWith(".onnx.json")),
    );
  } catch {
    return false;
  }
}

/**
 * Downloads, streaming SHA-256 verifies, extracts (.tar.bz2 via native Sherpa-ONNX),
 * and tracks offline Kokoro & Piper neural voice packs inside `Paths.document/speakon-voices/`.
 */
export class VoicePackManager {
  private readonly db: LocalSpeakOnDb;
  private activeTask: DownloadTask | null = null;
  private cancelled = false;
  private onPackDeleted?: (packId: string) => Promise<void> | void;

  constructor(db: LocalSpeakOnDb) {
    this.db = db;
  }

  registerDeleteHook(hook: (packId: string) => Promise<void> | void): void {
    this.onPackDeleted = hook;
  }

  listInstalled(): InstalledVoicePackState[] {
    const rows = this.db.listInstalledVoicePacks();
    const valid: InstalledVoicePackState[] = [];
    for (const row of rows) {
      try {
        const dir = new Directory(row.dirUri);
        if (dir.exists && directoryHasOnnxOrTokens(dir)) {
          valid.push(row);
        } else {
          this.db.removeInstalledVoicePack(row.id);
        }
      } catch {
        this.db.removeInstalledVoicePack(row.id);
      }
    }
    return valid;
  }

  getInstalledPack(packId: string): InstalledVoicePackState | null {
    return this.listInstalled().find((p) => p.id === packId) ?? null;
  }

  async downloadPack(
    packId: string,
    onProgress: (state: VoiceDownloadProgressState) => void,
  ): Promise<InstalledVoicePackState[]> {
    const spec = VOICE_PACKS[packId];
    if (!spec) {
      throw new Error(`Unknown voice pack: ${packId}`);
    }
    if (
      (Platform.OS !== "android" && Platform.OS !== "ios") ||
      TurboModuleRegistry.get("SherpaOnnx") == null
    ) {
      throw new Error(
        "Neural voice packs require a native mobile build with react-native-sherpa-onnx linked.",
      );
    }

    const freeBytes = getAvailableStorageBytes();
    if (freeBytes > 0 && freeBytes < Math.round(spec.sizeBytes * 2.4)) {
      throw new Error(
        `Insufficient free storage: need ~${Math.ceil((spec.sizeBytes * 2.4) / (1024 * 1024))} MB free to extract ${spec.label}.`,
      );
    }

    this.cancelled = false;
    const rootDir = getVoicesRootDirectory();
    const archiveFile = new File(rootDir, `${spec.filename}.part`);
    if (archiveFile.exists) {
      archiveFile.delete();
    }

    const packTargetDir = new Directory(rootDir, spec.id);
    if (packTargetDir.exists) {
      packTargetDir.delete();
    }
    packTargetDir.create({ intermediates: true, idempotent: true });

    const task = new DownloadTask(spec.url, archiveFile, {
      onProgress: (ev) => {
        onProgress({
          activePackId: packId,
          phase: "downloading",
          bytesWritten: ev.bytesWritten,
          bytesTotal: ev.totalBytes > 0 ? ev.totalBytes : spec.sizeBytes,
          extractPercent: 0,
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
        // Safe cleanup on older runtimes
      }
    }

    if (!downloaded || this.cancelled) {
      if (archiveFile.exists) archiveFile.delete();
      onProgress(INITIAL_VOICE_DOWNLOAD_STATE);
      return this.listInstalled();
    }

    onProgress({
      activePackId: packId,
      phase: "verifying",
      bytesWritten: spec.sizeBytes,
      bytesTotal: spec.sizeBytes,
      extractPercent: 0,
      errorMessage: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const actualHash = await computeFileSha256Streaming(downloaded);
    if (actualHash.toLowerCase() !== spec.sha256.toLowerCase()) {
      if (downloaded.exists) downloaded.delete();
      throw new Error(
        `SHA-256 verification failed for ${spec.filename}: expected ${spec.sha256}, got ${actualHash}`,
      );
    }

    onProgress({
      activePackId: packId,
      phase: "extracting",
      bytesWritten: spec.sizeBytes,
      bytesTotal: spec.sizeBytes,
      extractPercent: 0,
      errorMessage: null,
    });

    try {
      // Dynamic require keeps Bun unit tests & non-native environments clean.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const extraction = require("react-native-sherpa-onnx/extraction") as {
        extractArchive: (
          archive: {
            modelId: string;
            archivePath: string;
            format: "tar.bz2" | "tar.zst";
            fileSize: number;
          },
          targetPath: string,
          force?: boolean,
          onProgress?: (ev: { percent: number }) => void,
        ) => Promise<{ success: boolean; path?: string; reason?: string }>;
      };

      const res = await extraction.extractArchive(
        {
          modelId: spec.id,
          archivePath: toNativePath(downloaded.uri),
          format: "tar.bz2",
          fileSize: spec.sizeBytes,
        },
        toNativePath(packTargetDir.uri),
        true,
        (ev) => {
          onProgress({
            activePackId: packId,
            phase: "extracting",
            bytesWritten: spec.sizeBytes,
            bytesTotal: spec.sizeBytes,
            extractPercent: Math.max(0, Math.min(100, Math.round(ev.percent))),
            errorMessage: null,
          });
        },
      );

      if (!res.success) {
        throw new Error(res.reason || `Failed to extract ${spec.filename}`);
      }
    } finally {
      if (downloaded.exists) {
        downloaded.delete();
      }
    }

    const resolvedModelDir = resolveExtractedModelDir(packTargetDir, spec.extractedDirName);
    if (!directoryHasOnnxOrTokens(resolvedModelDir)) {
      throw new Error(`Extracted directory for ${spec.label} contains no ONNX voice files.`);
    }

    const record: InstalledVoicePackState = {
      id: spec.id,
      engine: spec.engine,
      dirUri: resolvedModelDir.uri,
      sha256: actualHash,
      sizeBytes: spec.sizeBytes,
      installedAt: new Date().toISOString(),
    };
    this.db.upsertInstalledVoicePack(record);
    onProgress(INITIAL_VOICE_DOWNLOAD_STATE);
    return this.listInstalled();
  }

  cancelDownload(): void {
    this.cancelled = true;
    const task = this.activeTask;
    this.activeTask = null;
    if (task) {
      try {
        task.cancel();
      } catch {
        // Ignore cancellation error
      }
    }
  }

  async deletePack(packId: string): Promise<void> {
    await this.onPackDeleted?.(packId);
    const installed = this.db.listInstalledVoicePacks().find((p) => p.id === packId);
    this.db.removeInstalledVoicePack(packId);
    try {
      const rootDir = getVoicesRootDirectory();
      const packFolder = new Directory(rootDir, packId);
      if (packFolder.exists) {
        packFolder.delete();
      } else if (installed) {
        const dir = new Directory(installed.dirUri);
        if (dir.exists) dir.delete();
      }
    } catch {
      // Ignore cleanup failures
    }
  }
}
