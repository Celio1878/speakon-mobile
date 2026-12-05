import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import type { MandarinPackManifestInfo } from "@/storage/mandarinStore";
import type { SqlBindParam, SqliteDriver } from "@/storage/offlineCache";

const PACK_FILENAME = "mandarin_pack.sqlite";
const PACK_TMP_FILENAME = "mandarin_pack.sqlite.part";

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

/**
 * Download the offline Mandarin SQLite pack from local desktop orchestrator, verify SHA-256
 * via expo-crypto before touching live storage, and atomically move into SQLite.defaultDatabaseDirectory.
 */
export async function downloadAndInstallMandarinPack(params: {
  serverUrl: string;
  tier: "starter" | "full";
  expectedSha256: string;
  version: string;
  sizeBytes: number;
  accessToken: string;
  deviceHeader: string | null;
}): Promise<{ info: MandarinPackManifestInfo; driver: SqliteDriver }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
  };
  if (params.deviceHeader) {
    headers["X-SpeakOn-Device"] = params.deviceHeader;
  }

  const tmpFile = new File(Paths.cache, PACK_TMP_FILENAME);
  if (tmpFile.exists) {
    tmpFile.delete();
  }

  const downloaded = await File.downloadFileAsync(
    `${params.serverUrl}/api/mandarin/offline-pack?tier=${params.tier}`,
    tmpFile,
    { headers, idempotent: true },
  );

  const rawBytes = await downloaded.bytes();
  const digestBuf = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, rawBytes);
  const actualHex = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (actualHex.toLowerCase() !== params.expectedSha256.toLowerCase()) {
    downloaded.delete();
    throw new Error(`Offline pack SHA-256 mismatch: expected ${params.expectedSha256}, got ${actualHex}`);
  }

  const dbDir = new Directory(SQLite.defaultDatabaseDirectory);
  if (!dbDir.exists) {
    dbDir.create({ intermediates: true, idempotent: true });
  }
  const destFile = new File(dbDir, PACK_FILENAME);
  if (destFile.exists) {
    destFile.delete();
  }
  downloaded.move(destFile);

  const driver = openOfflinePackDriver();
  if (!driver) {
    throw new Error("Failed to open installed Mandarin offline SQLite pack");
  }
  return {
    driver,
    info: {
      version: params.version,
      tier: params.tier,
      sha256: actualHex,
      size_bytes: params.sizeBytes,
      installed_at: new Date().toISOString(),
    },
  };
}
