import { Directory, DownloadTask, File, FileMode, Paths } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import { pickSingleFileSafely } from "@/models/filePicker";
import { computeFileSha256Streaming } from "@/models/streamingSha256";
import type { MandarinPackManifestInfo } from "@/storage/mandarinStore";
import type { SqlBindParam, SqliteDriver } from "@/storage/sqliteTypes";

const PACK_FILENAME = "mandarin_pack.sqlite";
const PACK_TMP_FILENAME = "mandarin_pack.sqlite.part";

export interface PublicMandarinPackEntry {
  tier: "starter" | "full";
  version: string;
  sha256: string;
  size_bytes: number;
  url: string;
}

export const DEFAULT_PACK_MANIFEST_URL =
  process.env.EXPO_PUBLIC_MANDARIN_PACK_MANIFEST_URL?.trim() ||
  "https://github.com/Celio1878/speakon-mobile/releases/latest/download/mandarin-packs.json";

export function openOfflinePackDriver(): SqliteDriver | null {
  try {
    const dbDir = new Directory(SQLite.defaultDatabaseDirectory);
    const targetFile = new File(dbDir, PACK_FILENAME);
    if (!targetFile.exists) {
      return null;
    }
    const db = SQLite.openDatabaseSync(PACK_FILENAME, { useNewConnection: true });
    return {
      execSync: (sql) => db.execSync(sql),
      runSync: (sql, params = []) => db.runSync(sql, params),
      getFirstSync: <T,>(sql: string, params: SqlBindParam[] = []) => db.getFirstSync<T>(sql, params),
      getAllSync: <T,>(sql: string, params: SqlBindParam[] = []) => db.getAllSync<T>(sql, params),
    };
  } catch {
    return null;
  }
}

function validateSqliteHeader(file: File): void {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const header = handle.readBytesSync(16);
    const ascii = String.fromCharCode(...Array.from(header.slice(0, 15)));
    if (!ascii.startsWith("SQLite format 3")) {
      throw new Error("Selected file is not a valid SQLite 3 database");
    }
  } finally {
    handle.close();
  }
}

export async function fetchPublicPackManifest(
  manifestUrl = DEFAULT_PACK_MANIFEST_URL,
): Promise<Partial<Record<"starter" | "full", PublicMandarinPackEntry>>> {
  const res = await fetch(manifestUrl);
  if (!res.ok) {
    throw new Error(`Mandarin pack release not published yet (HTTP ${res.status}). Use local .sqlite import in the meantime.`);
  }
  const payload = (await res.json()) as {
    starter?: PublicMandarinPackEntry;
    full?: PublicMandarinPackEntry;
  };
  return {
    starter: payload.starter,
    full: payload.full,
  };
}

/**
 * Download an offline Mandarin SQLite pack from a public release URL,
 * verify its SHA-256 in constant memory, and atomically move into SQLite.defaultDatabaseDirectory.
 */
export async function downloadAndInstallPublicMandarinPack(params: {
  entry: PublicMandarinPackEntry;
  onProgress?: (written: number, total: number) => void;
}): Promise<{ info: MandarinPackManifestInfo; driver: SqliteDriver }> {
  const tmpFile = new File(Paths.cache, PACK_TMP_FILENAME);
  if (tmpFile.exists) {
    tmpFile.delete();
  }

  const task = new DownloadTask(params.entry.url, tmpFile, {
    onProgress: (ev) => {
      params.onProgress?.(
        ev.bytesWritten,
        ev.totalBytes > 0 ? ev.totalBytes : params.entry.size_bytes,
      );
    },
  });
  let downloaded: File | null = null;
  try {
    downloaded = await task.downloadAsync();
  } finally {
    try {
      task.release();
    } catch {
      // Safe cleanup.
    }
  }
  if (!downloaded) {
    throw new Error("Mandarin pack download cancelled");
  }

  const actualHex = await computeFileSha256Streaming(downloaded);
  if (actualHex.toLowerCase() !== params.entry.sha256.toLowerCase()) {
    if (downloaded.exists) downloaded.delete();
    throw new Error(
      `Offline pack SHA-256 mismatch: expected ${params.entry.sha256}, got ${actualHex}`,
    );
  }

  validateSqliteHeader(downloaded);
  const dbDir = new Directory(SQLite.defaultDatabaseDirectory);
  if (!dbDir.exists) {
    dbDir.create({ intermediates: true, idempotent: true });
  }
  const destFile = new File(dbDir, PACK_FILENAME);
  if (destFile.exists) {
    destFile.delete();
  }
  await downloaded.move(destFile, { overwrite: true });

  const driver = openOfflinePackDriver();
  if (!driver) {
    throw new Error("Failed to open installed Mandarin offline SQLite pack");
  }
  return {
    driver,
    info: {
      version: params.entry.version,
      tier: params.entry.tier,
      sha256: actualHex,
      size_bytes: params.entry.size_bytes,
      installed_at: new Date().toISOString(),
    },
  };
}

/**
 * Import a local `.sqlite` Mandarin pack file picked by the user (`File.pickFileAsync`).
 */
export async function importLocalMandarinPack(
  tier: "starter" | "full" = "full",
): Promise<{ info: MandarinPackManifestInfo; driver: SqliteDriver } | null> {
  const sourceFile = await pickSingleFileSafely();
  if (!sourceFile) {
    return null;
  }
  validateSqliteHeader(sourceFile);
  const digest = await computeFileSha256Streaming(sourceFile);

  const dbDir = new Directory(SQLite.defaultDatabaseDirectory);
  if (!dbDir.exists) {
    dbDir.create({ intermediates: true, idempotent: true });
  }
  const destFile = new File(dbDir, PACK_FILENAME);
  if (destFile.exists) {
    destFile.delete();
  }
  await sourceFile.copy(destFile, { overwrite: true });

  const driver = openOfflinePackDriver();
  if (!driver) {
    throw new Error("Failed to open imported Mandarin SQLite pack");
  }

  return {
    driver,
    info: {
      version: "local-import",
      tier,
      sha256: digest,
      size_bytes: destFile.size ?? 0,
      installed_at: new Date().toISOString(),
    },
  };
}
